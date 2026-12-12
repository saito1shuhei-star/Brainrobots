import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ARENA_HEIGHT, ARENA_WIDTH } from '../data/missions';
import { getLoadoutKey } from '../data/parts';
import {
  buildDroneModel3D,
  disposeObject3D,
  updateDroneRigVisuals,
  type DroneMeshRig,
} from './droneMesh3d';
import {
  computeLeadPoint,
  getEffectiveSpreadRad,
  wrapAngle,
  type DryFireSim,
} from './physics';
import { clamp, computeStats } from './stats';
import { PlateauCityLayer } from './plateauCity';
import {
  buildAtmosphericSkyDome,
  buildProceduralEnvironmentMap,
  getSharedTextures,
} from './textures3d';
import type {
  ArenaEnvironment,
  BattleState,
  DroneEntity,
  Loadout,
  MissionDef,
} from './types';

export type BenchEnvMode = 'bench' | 'plateau';
export type BenchCameraView = 'follow' | 'fpv';

export interface UrbanFlightPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  bankRoll: number;
  flightPitch: number;
}

/**
 * 研究画面 PLATEAU 実在都市テスト飛行用の自律8の字旋回軌道（機体の速度・機動特性を反映）
 */
export function computeUrbanFlightPose(
  elapsed: number,
  maxSpeed: number,
  agilityFactor: number,
): UrbanFlightPose {
  const speedNorm = clamp((maxSpeed / 220) * agilityFactor, 0.65, 1.55);
  const t = elapsed * 0.28 * speedNorm;
  const rx = 56;
  const rz = 40;

  const x = Math.sin(t) * rx;
  const z = Math.sin(t * 2) * rz;
  const y = 21 + Math.sin(t * 1.5) * 4.5;

  const dx = Math.cos(t) * rx * 0.28 * speedNorm;
  const dz = Math.cos(t * 2) * 2 * rz * 0.28 * speedNorm;
  const dy = Math.cos(t * 1.5) * 1.5 * 4.5 * 0.28 * speedNorm;

  const ddx = -Math.sin(t) * rx * Math.pow(0.28 * speedNorm, 2);
  const ddz = -Math.sin(t * 2) * 4 * rz * Math.pow(0.28 * speedNorm, 2);

  const yaw = Math.atan2(dz, dx);
  const speedHoriz = Math.max(1, Math.hypot(dx, dz));
  // 進行方向に対する横加速度から自然なバンク角を算出
  const lateralAccel = (dx * ddz - dz * ddx) / speedHoriz;
  const bankRoll = clamp(lateralAccel * 0.045, -0.44, 0.44);
  const flightPitch = clamp(-dy * 0.035, -0.18, 0.18);

  return { x, y, z, yaw, bankRoll, flightPitch };
}

export const WORLD_SCALE = 0.1;

export type CameraMode = 'fpv' | 'follow' | 'overview';

export interface FpvCameraInput {
  playerX: number;
  playerY: number;
  playerZ?: number;
  angle: number;
  aimPitch?: number;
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
    const base = clamp(66 + (1.6 - clamp(aspect, 0.7, 2.2)) * 6, 62, 75);
    const speedBoost = clamp(speedRatio, 0, 1.4) * 5.8 + (overdriveActive ? 3.5 : 0);
    return clamp(base + speedBoost, 62, 85);
  }
  if (mode === 'follow') {
    const boost = clamp(speedRatio, 0, 1.4) * 4.5 + (overdriveActive ? 3.0 : 0);
    return clamp(56 + boost, 56, 68);
  }
  return 44;
}

export function computeOverviewCameraDistance(
  aspect: number,
  polarRad: number,
  fovDeg: number,
): number {
  const halfW = ARENA_WIDTH * WORLD_SCALE * 0.5 + 3.0;
  const halfD = ARENA_HEIGHT * WORLD_SCALE * 0.5 + 3.0;
  const tanHalfV = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
  const tanHalfH = tanHalfV * Math.max(0.4, aspect);
  const cosP = Math.cos(polarRad);
  const sinP = Math.sin(polarRad);
  const distV = halfD * (sinP / tanHalfV + cosP) * 0.94;
  const distH = (halfW / tanHalfH + halfD * cosP) * 0.94;
  return clamp(Math.max(distV, distH), 68, 240);
}

export function computePreviewCameraDistance(
  aspect: number,
  fovDeg: number,
): number {
  const fitRadius = 3.85;
  const tanHalfV = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
  const tanHalfH = tanHalfV * Math.max(0.4, aspect);
  return clamp(Math.max(fitRadius / tanHalfV, fitRadius / tanHalfH) * 0.88, 7.6, 17.5);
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
  const baseGimbal = 1 - skill * 0.72;
  const gimbalFactor = input.overdriveActive ? baseGimbal * 0.18 : baseGimbal;
  const stabilityPenalty = input.overdriveActive
    ? 0
    : clamp(1 - input.stability / 100, 0, 1);

  // 直接操縦ではプレイヤーの機首向きに忠実に追従する
  const lookYaw = clamp(input.lookYawOffset ?? 0, -0.45, 0.45);
  const desiredYaw = wrapAngle(input.angle + lookYaw);

  const recoilKick = input.recoilAnim * 0.052 * gimbalFactor;
  const hitPitch =
    input.hitFlash > 0
      ? Math.sin(input.elapsed * 58) * input.hitFlash * 0.13 * gimbalFactor
      : 0;
  const hitRoll =
    input.hitFlash > 0
      ? Math.cos(input.elapsed * 47) * input.hitFlash * 0.15 * gimbalFactor
      : 0;
  const microPitch =
    Math.sin(input.elapsed * 29) * stabilityPenalty * 0.02 * gimbalFactor;
  const microRoll =
    Math.cos(input.elapsed * 23) * stabilityPenalty * 0.022 * gimbalFactor;

  const lookPitch = clamp(input.lookPitchOffset ?? 0, -0.18, 0.18);
  const baseAimPitch = input.aimPitch ?? 0;
  const desiredPitch = clamp(
    baseAimPitch +
      input.pitch * 0.42 * gimbalFactor +
      recoilKick +
      hitPitch +
      microPitch +
      lookPitch,
    -0.84,
    0.84,
  );
  const desiredRoll = clamp(
    input.roll * 0.65 * gimbalFactor + hitRoll + microRoll,
    -0.22,
    0.22,
  );

  if (!smooth.initialized) {
    smooth.yaw = desiredYaw;
    smooth.pitch = desiredPitch;
    smooth.roll = desiredRoll;
    smooth.initialized = true;
  } else {
    // 操縦レスポンスを高めて直感的な3Dエイム感に
    smooth.yaw = wrapAngle(smooth.yaw + wrapAngle(desiredYaw - smooth.yaw) * 0.55);
    smooth.pitch += (desiredPitch - smooth.pitch) * 0.52;
    smooth.roll += (desiredRoll - smooth.roll) * 0.36;
  }

  const wp = arenaToWorld(input.playerX, input.playerY);
  const worldY = (input.playerZ ?? 24) * WORLD_SCALE;
  const hoverBob = Math.sin(input.elapsed * 4.5 + wp.x * 0.2) * 0.09;
  const localX = 0.46 - input.recoilAnim * 0.07 * gimbalFactor;

  return {
    position: {
      x: wp.x + Math.cos(input.angle) * localX,
      y: worldY + 0.82 + hoverBob,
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    return renderer;
  } catch {
    return null;
  }
}

function createHdrBloomComposer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  strength = 0.42,
  radius = 0.48,
  threshold = 0.94,
): EffectComposer | null {
  try {
    const rt = new THREE.WebGLRenderTarget(512, 512, {
      type: THREE.HalfFloatType,
      samples: renderer.capabilities.isWebGL2 ? 4 : 0,
    });
    const composer = new EffectComposer(renderer, rt);
    composer.setPixelRatio(renderer.getPixelRatio());
    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(512, 512),
      strength,
      radius,
      threshold,
    );
    const outputPass = new OutputPass();
    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);
    return composer;
  } catch {
    return null;
  }
}

function syncWebGLSize(
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera,
  canvas: HTMLCanvasElement,
  composer?: EffectComposer | null,
): { width: number; height: number } {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, Math.floor(rect.width));
  const height = Math.max(1, Math.floor(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

  if (renderer.getPixelRatio() !== dpr) {
    renderer.setPixelRatio(dpr);
    composer?.setPixelRatio(dpr);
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
    composer?.setPixelRatio(dpr);
    composer?.setSize(width, height);
  }
  return { width, height };
}

function sync2dOverlayCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
): CanvasRenderingContext2D | null {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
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

function addStandardLights(
  scene: THREE.Scene,
  withShadow = false,
): THREE.DirectionalLight {
  const hemi = new THREE.HemisphereLight(0xd8efff, 0x101a28, 1.05);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfffaf2, 2.15);
  key.position.set(28, 56, 32);
  if (withShadow) {
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 6;
    key.shadow.camera.far = 180;
    const bound = 58;
    key.shadow.camera.left = -bound;
    key.shadow.camera.right = bound;
    key.shadow.camera.top = bound;
    key.shadow.camera.bottom = -bound;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
  }
  scene.add(key);
  scene.add(key.target);

  const rim = new THREE.DirectionalLight(0x38bdf8, 1.05);
  rim.position.set(-34, 26, -40);
  scene.add(rim);

  const warmFill = new THREE.DirectionalLight(0xf59e0b, 0.44);
  warmFill.position.set(36, 14, -28);
  scene.add(warmFill);

  return key;
}

// ============================================================
// 1. 広大 140m 立体戦場 3D レンダラー + 高精細 PBR / レーダー HUD
// ============================================================
export class BattleRenderer3D {
  private webglCanvas: HTMLCanvasElement;
  private hudCanvas: HTMLCanvasElement;
  private onTapEnemy: (arenaX: number, arenaY: number) => void;
  private onSelectEnemyId?: (enemyId: string) => void;
  private onAimDelta?: (deltaYawRad: number, deltaPitchRad: number) => void;

  private renderer: THREE.WebGLRenderer | null;
  private composer: EffectComposer | null = null;
  private scene: THREE.Scene;
  private fog: THREE.FogExp2;
  private camera: THREE.PerspectiveCamera;
  private keyLight: THREE.DirectionalLight;
  private muzzleLight: THREE.PointLight;
  private explosionLight: THREE.PointLight;
  private hangarEnvMap: THREE.Texture | null = null;
  private orbitalEnvMap: THREE.Texture | null = null;

  private indoorGroup = new THREE.Group();
  private orbitalGroup = new THREE.Group();
  private urbanGroup = new THREE.Group();
  private plateauCity: PlateauCityLayer | null = null;
  private coversGroup = new THREE.Group();
  private floatingMarkers: THREE.Object3D[] = [];
  private orbitalDebrisMeshes: { obj: THREE.Object3D; baseY: number; phase: number }[] = [];
  private starfield: THREE.Points | null = null;
  private earthMesh: THREE.Mesh | null = null;
  private lastMissionId = '';
  private currentEnv: ArenaEnvironment = 'indoor';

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
  private camPolar = 0.84;
  private camZoom = 1.0;
  private focusTarget = new THREE.Vector3(0, 1.1, 0);
  private tpsYawSmooth = -Math.PI / 2;
  private tpsPitchSmooth = 0;
  private tpsInitialized = false;

  private fpvSmooth: FpvSmoothState = { yaw: 0, pitch: 0, roll: 0, initialized: false };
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
    onAimDelta?: (deltaYawRad: number, deltaPitchRad: number) => void,
  ) {
    this.webglCanvas = webglCanvas;
    this.hudCanvas = hudCanvas;
    this.onTapEnemy = onTapEnemy;
    this.onSelectEnemyId = onSelectEnemyId;
    this.onAimDelta = onAimDelta;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x091019);
    this.fog = new THREE.FogExp2(0x091019, 0.0036);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(66, 1.77, 0.22, 460);
    this.renderer = createSafeWebGLRenderer(webglCanvas);
    if (this.renderer) {
      this.hangarEnvMap = buildProceduralEnvironmentMap(this.renderer, 'hangar');
      this.orbitalEnvMap = buildProceduralEnvironmentMap(this.renderer, 'orbital');
      this.scene.environment = this.hangarEnvMap;
      this.composer = createHdrBloomComposer(this.renderer, this.scene, this.camera, 0.44, 0.48, 0.94);
    }

    this.keyLight = addStandardLights(this.scene, true);

    // 動的マズル＆爆発ポイントライト（周囲の鋼板床と遮蔽物を照らす）
    this.muzzleLight = new THREE.PointLight(0x38bdf8, 0, 24, 1.8);
    this.explosionLight = new THREE.PointLight(0xf97316, 0, 38, 1.6);
    this.scene.add(this.muzzleLight, this.explosionLight);

    this.buildIndoorEnvironment();
    this.buildOrbitalEnvironment();
    this.buildUrbanEnvironment();
    this.scene.add(this.indoorGroup, this.orbitalGroup, this.urbanGroup, this.coversGroup);
    this.orbitalGroup.visible = false;
    this.urbanGroup.visible = false;

    const lockGeo = new THREE.RingGeometry(2.2, 2.68, 32);
    lockGeo.rotateX(-Math.PI / 2);
    const lockMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.targetLockRing = new THREE.Mesh(lockGeo, lockMat);
    this.targetLockRing.position.y = 0.14;
    this.targetLockRing.visible = false;
    this.scene.add(this.targetLockRing);

    this.bulletGeo = new THREE.BoxGeometry(1.15, 0.2, 0.2);
    this.particleGeo = new THREE.BoxGeometry(0.36, 0.36, 0.36);
    this.debrisGeo = new THREE.DodecahedronGeometry(0.34, 0);
    this.ringGeo = new THREE.RingGeometry(0.72, 1.0, 28);
    this.ringGeo.rotateX(-Math.PI / 2);

    this.bindTouchControls();
  }

  private addBoundaryHologram(
    targetGroup: THREE.Group,
    w: number,
    h: number,
    ringColor: number,
  ): void {
    const heights = [7.5, 14.5];
    for (const hy of heights) {
      const mat = new THREE.MeshBasicMaterial({
        color: ringColor,
        transparent: true,
        opacity: hy > 10 ? 0.16 : 0.3,
        depthWrite: false,
      });
      const bars: [number, number, number, number][] = [
        [0, -h * 0.5, w, 0.2],
        [0, h * 0.5, w, 0.2],
        [-w * 0.5, 0, 0.2, h],
        [w * 0.5, 0, 0.2, h],
      ];
      for (const [bx, bz, bw, bd] of bars) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.16, bd), mat);
        bar.position.set(bx, hy, bz);
        targetGroup.add(bar);
      }
    }

    // 中央大型戦術リング
    const centerRingGeo = new THREE.RingGeometry(24, 24.6, 64);
    centerRingGeo.rotateX(-Math.PI / 2);
    const centerRing = new THREE.Mesh(
      centerRingGeo,
      new THREE.MeshBasicMaterial({
        color: ringColor,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    centerRing.position.y = 0.08;
    targetGroup.add(centerRing);

    // 4隅空中ホログラムマーカー
    const markerMat = new THREE.MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: 0.72,
      wireframe: true,
    });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(1.4, 0), markerMat);
        diamond.position.set(sx * (w * 0.5 + 0.5), 11.0, sz * (h * 0.5 + 0.5));
        targetGroup.add(diamond);
        this.floatingMarkers.push(diamond);
      }
    }
  }

  private buildIndoorEnvironment(): void {
    const tex = getSharedTextures();
    const w = ARENA_WIDTH * WORLD_SCALE; // 140m
    const h = ARENA_HEIGHT * WORLD_SCALE; // 140m

    // 格納庫大気スカイドーム
    this.indoorGroup.add(buildAtmosphericSkyDome(0x050912, 0x0b1626, 0x152840, 360));

    // 高精細 PBR 工業鋼板フロア（法線マップ＋ウェット金属反射）
    const floorGeo = new THREE.PlaneGeometry(w, h);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xd0dce8,
      roughness: 0.54,
      metalness: 0.48,
      envMapIntensity: 1.25,
    });
    if (tex.hangarFloor.map) floorMat.map = tex.hangarFloor.map;
    if (tex.hangarFloor.normalMap) {
      floorMat.normalMap = tex.hangarFloor.normalMap;
      floorMat.normalScale = new THREE.Vector2(0.85, 0.85);
    } else if (tex.hangarFloor.bumpMap) {
      floorMat.bumpMap = tex.hangarFloor.bumpMap;
      floorMat.bumpScale = 0.08;
    }
    if (tex.hangarFloor.roughnessMap) floorMat.roughnessMap = tex.hangarFloor.roughnessMap;
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = true;
    this.indoorGroup.add(floor);

    // 工業格納庫の外周防護壁・鉄骨支柱・上部トラス梁・HDR天井リニアLED照明
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x3a4a5e,
      roughness: 0.56,
      metalness: 0.52,
      map: tex.coverConcrete.map ?? undefined,
      normalMap: tex.coverConcrete.normalMap ?? undefined,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x263445,
      roughness: 0.4,
      metalness: 0.76,
      map: tex.armorMetal.map ?? undefined,
      normalMap: tex.armorMetal.normalMap ?? undefined,
    });
    const ledStripMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xe0f2fe).multiplyScalar(1.85),
      toneMapped: false,
    });
    const warnStripMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xf59e0b).multiplyScalar(1.55),
      toneMapped: false,
    });

    const wallH = 6.5;
    const wallSpecs: [number, number, number, number][] = [
      [0, -h * 0.5 - 1.0, w + 4, 2.0],
      [0, h * 0.5 + 1.0, w + 4, 2.0],
      [-w * 0.5 - 1.0, 0, 2.0, h],
      [w * 0.5 + 1.0, 0, 2.0, h],
    ];
    for (const [wx, wz, bw, bd] of wallSpecs) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(bw, wallH, bd), wallMat);
      wall.position.set(wx, wallH * 0.5, wz);
      wall.receiveShadow = true;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.25, bd), warnStripMat);
      trim.position.set(wx, wallH + 0.12, wz);
      this.indoorGroup.add(wall, trim);
    }

    // 外周 20 本の巨大工業ハンガー支柱＋天井トラス照明
    const pillarPositions: [number, number][] = [];
    for (let i = -2; i <= 2; i++) {
      const offset = i * (w * 0.24);
      pillarPositions.push([offset, -h * 0.5 - 1.2]);
      pillarPositions.push([offset, h * 0.5 + 1.2]);
      pillarPositions.push([-w * 0.5 - 1.2, offset]);
      pillarPositions.push([w * 0.5 + 1.2, offset]);
    }
    for (const [px, pz] of pillarPositions) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(2.6, 18, 2.6), steelMat);
      col.position.set(px, 9, pz);
      col.castShadow = true;
      col.receiveShadow = true;
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.45, 1.6), ledStripMat);
      lamp.position.set(px, 16.5, pz);
      this.indoorGroup.add(col, lamp);
    }

    // 上空トラス横断ビーム（格納庫の天井スケール感を演出）
    for (const zOff of [-38, 0, 38]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(w + 2, 1.1, 1.4), steelMat);
      beam.position.set(0, 22, zOff);
      const lightBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.28, 0.5), ledStripMat);
      lightBar.position.set(0, 21.3, zOff);
      this.indoorGroup.add(beam, lightBar);
    }

    this.addBoundaryHologram(this.indoorGroup, w, h, 0x22d3ee);
  }

  private buildOrbitalEnvironment(): void {
    const tex = getSharedTextures();
    const w = ARENA_WIDTH * WORLD_SCALE;
    const h = ARENA_HEIGHT * WORLD_SCALE;

    // 宇宙空間用の透過ホログラムグリッド
    const grid = new THREE.GridHelper(Math.max(w, h), 20, 0x22d3ee, 0x16324f);
    grid.position.y = 0.0;
    const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
    for (const m of gridMats) {
      m.transparent = true;
      m.opacity = 0.3;
    }
    this.orbitalGroup.add(grid);

    // 1400個の高精細スターフィールド
    const starCount = 1400;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const palette = [
      new THREE.Color(0xf8fafc),
      new THREE.Color(0xbae6fd),
      new THREE.Color(0xfde68a),
      new THREE.Color(0x93c5fd),
    ];
    for (let i = 0; i < starCount; i++) {
      const u = ((i * 73.137) % 1 + 1) % 1;
      const v = ((i * 41.913) % 1 + 1) % 1;
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const radius = 210 + (i % 9) * 18;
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
      size: 1.7,
      vertexColors: true,
      transparent: true,
      opacity: 0.94,
      fog: false,
    });
    this.starfield = new THREE.Points(starGeo, starMat);
    this.orbitalGroup.add(this.starfield);

    // 遠景の高解像度プロシージャル地球＋大気リムグロー
    const earthGroup = new THREE.Group();
    earthGroup.position.set(18, -112, -210);
    const earthMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.65,
      metalness: 0.1,
      emissive: 0x092447,
      emissiveIntensity: 0.35,
      fog: false,
    });
    if (tex.earthSurface) {
      earthMat.map = tex.earthSurface;
    } else {
      earthMat.color.setHex(0x0b3b76);
    }
    this.earthMesh = new THREE.Mesh(new THREE.SphereGeometry(148, 48, 32), earthMat);
    const atmoRim = new THREE.Mesh(
      new THREE.SphereGeometry(152.5, 48, 32),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.24,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      }),
    );
    earthGroup.add(this.earthMesh, atmoRim);
    this.orbitalGroup.add(earthGroup);

    this.addBoundaryHologram(this.orbitalGroup, w, h, 0x38bdf8);
  }

  private buildUrbanEnvironment(): void {
    const tex = getSharedTextures();
    const w = ARENA_WIDTH * WORLD_SCALE; // 140m
    const h = ARENA_HEIGHT * WORLD_SCALE; // 140m

    // 丸の内トワイライト大気スカイドーム
    this.urbanGroup.add(buildAtmosphericSkyDome(0x050e22, 0x0f2442, 0x24496e, 720));

    // 広域市街地ダークアスファルト地盤（丸の内周辺540m四方）
    const roadGeo = new THREE.PlaneGeometry(540, 540);
    roadGeo.rotateX(-Math.PI / 2);
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x16202e,
      roughness: 0.76,
      metalness: 0.28,
      envMapIntensity: 0.95,
    });
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.position.y = -0.08;
    road.receiveShadow = true;
    this.urbanGroup.add(road);

    // 140m戦闘広場プレート（視認性の高い戦術グリッド舗装）
    const plazaGeo = new THREE.PlaneGeometry(w, h);
    plazaGeo.rotateX(-Math.PI / 2);
    const plazaMat = new THREE.MeshStandardMaterial({
      color: 0x36475c,
      roughness: 0.62,
      metalness: 0.4,
      map: tex.hangarFloor.map ?? undefined,
      normalMap: tex.hangarFloor.normalMap ?? undefined,
      roughnessMap: tex.hangarFloor.roughnessMap ?? undefined,
    });
    const plaza = new THREE.Mesh(plazaGeo, plazaMat);
    plaza.position.y = 0.0;
    plaza.receiveShadow = true;
    this.urbanGroup.add(plaza);

    // 都市広域戦術グリッドライン
    const cityGrid = new THREE.GridHelper(420, 42, 0x38bdf8, 0x17283d);
    cityGrid.position.y = 0.04;
    const gridMats = Array.isArray(cityGrid.material)
      ? cityGrid.material
      : [cityGrid.material];
    for (const m of gridMats) {
      m.transparent = true;
      m.opacity = 0.24;
    }
    this.urbanGroup.add(cityGrid);

    this.addBoundaryHologram(this.urbanGroup, w, h, 0x38bdf8);
  }

  private ensureUrbanPlateauCity(): PlateauCityLayer {
    if (!this.plateauCity) {
      this.plateauCity = new PlateauCityLayer({
        scale: 0.62,
        clearCenterHalfSize: 78,
        errorTarget: 16,
      });
      this.urbanGroup.add(this.plateauCity.root);
    }
    return this.plateauCity;
  }

  public getPlateauStatusLabel(): string | null {
    if (this.currentEnv !== 'urban' || !this.plateauCity) return null;
    return this.plateauCity.getStatusLabel();
  }

  private syncEnvironmentAndCovers(mission: MissionDef): void {
    const nextEnv: ArenaEnvironment = mission.environment ?? 'indoor';
    if (this.currentEnv !== nextEnv) {
      this.currentEnv = nextEnv;
      this.indoorGroup.visible = nextEnv === 'indoor';
      this.orbitalGroup.visible = nextEnv === 'orbital';
      this.urbanGroup.visible = nextEnv === 'urban';

      const bgHex =
        nextEnv === 'orbital'
          ? 0x02050c
          : nextEnv === 'urban'
            ? 0x0c1728
            : 0x091019;
      (this.scene.background as THREE.Color).setHex(bgHex);
      this.fog.color.setHex(bgHex);
      this.camera.far = nextEnv === 'urban' ? 920 : 460;
      this.camera.updateProjectionMatrix();

      if (this.renderer) {
        this.scene.environment =
          nextEnv === 'orbital' ? this.orbitalEnvMap : this.hangarEnvMap;
      }
    }

    if (nextEnv === 'urban') {
      this.ensureUrbanPlateauCity();
    }

    if (this.lastMissionId === mission.id) return;
    this.lastMissionId = mission.id;
    this.orbitalDebrisMeshes = [];

    while (this.coversGroup.children.length > 0) {
      const child = this.coversGroup.children[0];
      this.coversGroup.remove(child);
      disposeObject3D(child);
    }

    const tex = getSharedTextures();

    if (nextEnv === 'urban') {
      // 市街地戦（URBAN TRIAL）の軽量ビル街区遮蔽ボックス（PLATEAU戦術調色と統一）
      const bldgMat = new THREE.MeshStandardMaterial({
        color: 0x2b3c52,
        roughness: 0.64,
        metalness: 0.34,
        map: tex.coverConcrete.map ?? undefined,
        bumpMap: tex.coverConcrete.bumpMap ?? undefined,
        bumpScale: 0.05,
      });
      const roofMat = new THREE.MeshStandardMaterial({
        color: 0x4b627d,
        roughness: 0.45,
        metalness: 0.55,
      });
      const cyanTrimMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0x38bdf8).multiplyScalar(1.65),
        transparent: true,
        opacity: 0.86,
        toneMapped: false,
      });

      for (const c of mission.covers) {
        const bw = c.w * WORLD_SCALE;
        const bd = c.h * WORLD_SCALE;
        const bh = c.height ?? 12.0;
        const center = arenaToWorld(c.x + c.w * 0.5, c.y + c.h * 0.5);

        const tower = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), bldgMat);
        tower.position.set(center.x, bh * 0.5, center.z);
        tower.castShadow = true;
        tower.receiveShadow = true;

        const parapet = new THREE.Mesh(
          new THREE.BoxGeometry(bw + 0.3, 0.45, bd + 0.3),
          roofMat,
        );
        parapet.position.set(center.x, bh + 0.22, center.z);

        const edgeRim = new THREE.Mesh(
          new THREE.BoxGeometry(bw + 0.36, 0.16, bd + 0.36),
          cyanTrimMat,
        );
        edgeRim.position.set(center.x, bh + 0.52, center.z);

        // 中層フロアシアンライン（FPV距離感の目安）
        const midBand = new THREE.Mesh(
          new THREE.BoxGeometry(bw + 0.14, 0.14, bd + 0.14),
          cyanTrimMat,
        );
        midBand.position.set(center.x, bh * 0.5, center.z);

        this.coversGroup.add(tower, parapet, edgeRim, midBand);
      }
      return;
    }

    if (nextEnv === 'orbital') {
      const rockMat = new THREE.MeshStandardMaterial({
        color: 0x8090a2,
        roughness: 0.84,
        metalness: 0.22,
        map: tex.debrisRock.map ?? undefined,
        bumpMap: tex.debrisRock.bumpMap ?? undefined,
        bumpScale: 0.24,
      });
      const trussMat = new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.38,
        metalness: 0.78,
        map: tex.armorMetal.map ?? undefined,
      });
      const solarMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.24,
        metalness: 0.65,
        map: tex.solarPanel.map ?? undefined,
        bumpMap: tex.solarPanel.bumpMap ?? undefined,
        bumpScale: 0.04,
      });
      const beaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

      mission.covers.forEach((c, idx) => {
        const bw = c.w * WORLD_SCALE;
        const bd = c.h * WORLD_SCALE;
        const bh = c.height ?? 6.0;
        const center = arenaToWorld(c.x + c.w * 0.5, c.y + c.h * 0.5);
        const debrisGroup = new THREE.Group();
        debrisGroup.position.set(center.x, bh * 0.42, center.z);

        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.0, 1), rockMat);
        rock.scale.set(bw * 0.54, bh * 0.48, bd * 0.56);
        rock.rotation.set(idx * 0.6, idx * 1.1, 0.3);
        rock.castShadow = true;
        rock.receiveShadow = true;
        debrisGroup.add(rock);

        const beam = new THREE.Mesh(
          new THREE.BoxGeometry(bw * 0.94, 0.48, 0.58),
          trussMat,
        );
        beam.position.set(0, bh * 0.34, 0);
        beam.rotation.set(0.2, idx * 0.5, 0.24);
        beam.castShadow = true;

        const panel = new THREE.Mesh(
          new THREE.BoxGeometry(bw * 0.52, 0.12, bd * 0.78),
          solarMat,
        );
        panel.position.set(bw * 0.16, bh * 0.42, 0);
        panel.rotation.z = -0.35;
        panel.castShadow = true;

        const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), beaconMat);
        beacon.position.set(0, bh * 0.62, 0);
        debrisGroup.add(beam, panel, beacon);

        this.coversGroup.add(debrisGroup);
        this.orbitalDebrisMeshes.push({
          obj: debrisGroup,
          baseY: bh * 0.42,
          phase: idx * 1.7,
        });
      });
      return;
    }

    // 屋内リアル重装甲バリケード＆立体ピラー
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x1e2b3a,
      roughness: 0.55,
      metalness: 0.6,
      map: tex.armorMetal.map ?? undefined,
    });
    const blockMat = new THREE.MeshStandardMaterial({
      color: 0xaab8c8,
      roughness: 0.62,
      metalness: 0.35,
      map: tex.coverConcrete.map ?? undefined,
      bumpMap: tex.coverConcrete.bumpMap ?? undefined,
      bumpScale: 0.08,
      roughnessMap: tex.coverConcrete.roughnessMap ?? undefined,
    });
    const holoTopMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.72,
    });

    for (const c of mission.covers) {
      const bw = c.w * WORLD_SCALE;
      const bd = c.h * WORLD_SCALE;
      const bh = c.height ?? 5.2;
      const center = arenaToWorld(c.x + c.w * 0.5, c.y + c.h * 0.5);

      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(bw + 0.5, 0.55, bd + 0.5),
        baseMat,
      );
      plinth.position.set(center.x, 0.275, center.z);
      plinth.castShadow = true;
      plinth.receiveShadow = true;

      const block = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), blockMat);
      block.position.set(center.x, bh * 0.5, center.z);
      block.castShadow = true;
      block.receiveShadow = true;

      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(bw * 0.88, 0.42, bd * 0.88),
        baseMat,
      );
      cap.position.set(center.x, bh + 0.21, center.z);
      cap.castShadow = true;
      cap.receiveShadow = true;

      const antenna = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.12, 1.8, 10),
        baseMat,
      );
      antenna.position.set(center.x, bh + 1.25, center.z);

      const beacon = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.32, 0),
        holoTopMat,
      );
      beacon.position.set(center.x, bh + 2.25, center.z);

      this.coversGroup.add(plinth, block, cap, antenna, beacon);
    }
  }

  private animateEnvironment(elapsed: number): void {
    for (let i = 0; i < this.floatingMarkers.length; i++) {
      const m = this.floatingMarkers[i];
      m.rotation.y = elapsed * 0.9 + i;
      m.position.y = 11.0 + Math.sin(elapsed * 2.1 + i * 1.4) * 0.55;
    }
    if (this.currentEnv === 'orbital') {
      if (this.starfield) {
        this.starfield.rotation.y = elapsed * 0.006;
      }
      if (this.earthMesh) {
        this.earthMesh.rotation.y = elapsed * 0.008;
      }
      for (const item of this.orbitalDebrisMeshes) {
        item.obj.position.y = item.baseY + Math.sin(elapsed * 1.1 + item.phase) * 0.34;
        item.obj.rotation.y = Math.sin(elapsed * 0.18 + item.phase) * 0.12;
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
      const key = `${getLoadoutKey(drone.loadout)}|${drone.team}`;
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
        entry.rig.aimCone.visible = this.cameraMode === 'overview';
      }

      const wPos = arenaToWorld(drone.x, drone.y);
      const worldY = drone.z * WORLD_SCALE;
      const isPlayer = drone.team === 'player';
      const playerCooling = isPlayer && state.playerInput.cooling;
      updateDroneRigVisuals(entry.rig, {
        worldX: wPos.x,
        worldY,
        worldZ: wPos.z,
        angle: drone.angle,
        pitch: clamp(drone.aimPitch + drone.pitch, -0.82, 0.82),
        roll: drone.roll,
        recoilAnim: drone.recoilAnim,
        muzzleFlash: drone.muzzleFlash,
        hitFlash: drone.hitFlash,
        thrustIntensity: drone.thrustIntensity,
        boostIntensity: drone.boostIntensity,
        rcsLeftPulse: drone.rcsLeftPulse,
        rcsRightPulse: drone.rcsRightPulse,
        stability: drone.stability,
        heatRatio: drone.heat / Math.max(1, drone.stats.heatCapacity),
        overheated: drone.overheated,
        overdrive: isPlayer && state.overdriveActiveTimer > 0,
        cooling: playerCooling,
        spreadRad: getEffectiveSpreadRad(drone),
        elapsed: state.elapsed,
        alive: drone.alive,
      });

      // FPV1人称視点では背の高い人型・甲虫角などがカメラへ映り込まないよう自機メッシュのみ非表示
      if (isPlayer && this.cameraMode === 'fpv') {
        entry.rig.root.visible = false;
      }

      if (isPlayer && drone.alive) {
        // シャドウカメラを自機周辺へ追従させて高解像度シャドウ維持
        this.keyLight.target.position.set(wPos.x, Math.max(0, worldY - 2), wPos.z);
        this.keyLight.position.set(wPos.x + 28, Math.max(56, worldY + 46), wPos.z + 32);

        // 射撃時の動的マズルポイントライト
        if (drone.muzzleFlash > 0) {
          const cosEl = Math.cos(drone.aimPitch);
          this.muzzleLight.position.set(
            wPos.x + cosEl * Math.cos(drone.angle) * 2.6,
            worldY + Math.sin(drone.aimPitch) * 2.6 + 0.3,
            wPos.z + cosEl * Math.sin(drone.angle) * 2.6,
          );
          this.muzzleLight.color.set(drone.weapon.color);
          this.muzzleLight.intensity = 10 * (drone.muzzleFlash / 0.095);
        } else {
          this.muzzleLight.intensity = 0;
        }
      }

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
      this.targetLockRing.position.set(
        lp.x,
        Math.max(0.14, lockedEnemy.z * WORLD_SCALE - 0.65),
        lp.z,
      );
      this.targetLockRing.rotation.z = state.elapsed * 2.4;
      const pulse = 1 + Math.sin(state.elapsed * 6) * 0.08;
      this.targetLockRing.scale.setScalar(pulse);
    } else {
      this.targetLockRing.visible = false;
    }
  }

  private ensureBulletMesh(index: number): THREE.Mesh {
    while (this.bulletPool.length <= index) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false });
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
        toneMapped: false,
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
        roughness: 0.45,
        metalness: 0.65,
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(this.debrisGeo, mat);
      mesh.castShadow = true;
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
        blending: THREE.AdditiveBlending,
        toneMapped: false,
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
      const wy = p.z * WORLD_SCALE;
      mesh.visible = true;
      mesh.position.set(wp.x, wy, wp.z);
      mesh.rotation.order = 'YZX';
      const horizSpd = Math.max(1e-4, Math.hypot(p.vx, p.vy));
      mesh.rotation.set(0, -Math.atan2(p.vy, p.vx), Math.atan2(p.vz, horizSpd));
      if (p.kind === 'laser') {
        mesh.scale.set(6.4, 0.62, 0.62);
      } else if (p.kind === 'emp') {
        mesh.scale.set(2.4, 2.2, 3.6);
      } else if (p.kind === 'loitering') {
        mesh.scale.set(2.1, 1.35, 2.8);
      } else if (p.kind === 'explosive') {
        mesh.scale.set(1.9, 1.65, 1.65);
      } else if (p.kind === 'missile' || p.kind === 'rocket') {
        mesh.scale.set(1.8, 1.35, 1.35);
      } else {
        const s = p.radius > 3.2 ? 1.65 : 1.1;
        mesh.scale.set(s * 1.4, s, s);
      }
      (mesh.material as THREE.MeshBasicMaterial).color.set(p.color).multiplyScalar(p.kind === 'laser' ? 2.4 : 1.85);
    }
    for (let i = projs.length; i < this.bulletPool.length; i++) {
      this.bulletPool[i].visible = false;
    }

    let basicIdx = 0;
    let debrisIdx = 0;
    let ringIdx = 0;
    let maxRingFlash = 0;
    const parts = state.particles;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const wp = arenaToWorld(p.x, p.y);
      const wy = Math.max(0.2, p.z * WORLD_SCALE);
      const lifeRatio = clamp(p.life / Math.max(0.01, p.maxLife), 0, 1);

      if (p.kind === 'ring') {
        const ring = this.ensureRingMesh(ringIdx++);
        ring.visible = true;
        ring.position.set(wp.x, wy, wp.z);
        const expand = 0.9 + (1 - lifeRatio) * 8.2;
        ring.scale.setScalar(expand);
        const mat = ring.material as THREE.MeshBasicMaterial;
        mat.color.set(p.color).multiplyScalar(2.1);
        mat.opacity = lifeRatio * 0.86;
        if (lifeRatio > maxRingFlash) {
          maxRingFlash = lifeRatio;
          this.explosionLight.position.set(wp.x, wy + 1.2, wp.z);
          this.explosionLight.color.set(p.color);
        }
      } else if (p.kind === 'debris') {
        const deb = this.ensureDebrisMesh(debrisIdx++);
        deb.visible = true;
        const arcY = wy + Math.sin((1 - lifeRatio) * Math.PI) * 1.8;
        deb.position.set(wp.x, Math.max(0.22, arcY), wp.z);
        deb.rotation.set(
          state.elapsed * 6.5 + i,
          state.elapsed * 5.2 + i * 1.3,
          state.elapsed * 4.1,
        );
        deb.scale.setScalar(Math.max(0.28, p.size * 0.28 * lifeRatio));
        const mat = deb.material as THREE.MeshStandardMaterial;
        mat.color.set(p.color);
        mat.opacity = Math.min(1, lifeRatio * 1.4);
      } else {
        const mesh = this.ensureParticleMesh(basicIdx++);
        mesh.visible = true;
        const lift = p.kind === 'trail' ? 0.0 : (1 - lifeRatio) * (p.kind === 'smoke' ? 1.4 : 0.6);
        mesh.position.set(wp.x, wy + lift, wp.z);
        const sz =
          p.kind === 'trail'
            ? p.size * 0.25 * lifeRatio
            : p.size * 0.3 + (p.kind === 'smoke' ? (1 - lifeRatio) * 1.3 : 0);
        mesh.scale.setScalar(Math.max(0.14, sz));
        const mat = mesh.material as THREE.MeshBasicMaterial;
        mat.color.set(p.color).multiplyScalar(p.kind === 'smoke' ? 0.9 : 1.75);
        mat.opacity = lifeRatio * (p.kind === 'trail' ? 0.62 : 0.88);
      }
    }
    this.explosionLight.intensity = maxRingFlash * 18;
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
        ? clamp(
            Math.hypot(player.vx, player.vy, player.vz) / Math.max(100, player.stats.maxSpeed) +
              player.boostIntensity * 0.35,
            0,
            1.4,
          )
        : 0;
    const isOverdrive = state.overdriveActiveTimer > 0;
    const targetFov = computeCameraFovForMode(
      this.cameraMode,
      this.camera.aspect,
      speedRatio,
      isOverdrive,
    );
    const desiredNear =
      this.cameraMode === 'fpv' ? 0.22 : this.cameraMode === 'follow' ? 0.35 : 0.5;
    const nextFov =
      this.cameraMode !== 'overview'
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
    this.fog.density =
      this.currentEnv === 'orbital'
        ? 0.0012
        : this.currentEnv === 'urban'
          ? this.cameraMode === 'overview'
            ? 0.0014
            : 0.0022
          : this.cameraMode === 'overview'
            ? 0.0022
            : 0.0036;

    const lockedEnemy =
      player?.targetId != null
        ? state.drones.find((d) => d.id === player.targetId && d.alive) ?? null
        : null;

    // 1. FPV（コクピット／機首カメラ：3D高度＋3D仰角完全追従）
    if (this.cameraMode === 'fpv' && player && player.alive) {
      const pose = computeFpvCameraPose(
        {
          playerX: player.x,
          playerY: player.y,
          playerZ: player.z,
          angle: player.angle,
          aimPitch: player.aimPitch,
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

    // 2. 本格 3D TPS 追従カメラ（自機後方・3D高度＋仰角方向へ滑らか追従）
    if (this.cameraMode === 'follow' && player && player.alive) {
      const wp = arenaToWorld(player.x, player.y);
      const playerY = player.z * WORLD_SCALE;
      if (!this.tpsInitialized) {
        this.tpsYawSmooth = player.angle;
        this.tpsPitchSmooth = player.aimPitch;
        this.tpsInitialized = true;
      } else {
        this.tpsYawSmooth = wrapAngle(
          this.tpsYawSmooth + wrapAngle(player.angle - this.tpsYawSmooth) * 0.28,
        );
        this.tpsPitchSmooth += (player.aimPitch - this.tpsPitchSmooth) * 0.3;
      }
      const cosEl = Math.cos(this.tpsPitchSmooth);
      const sinEl = Math.sin(this.tpsPitchSmooth);
      const horizFwdX = Math.cos(this.tpsYawSmooth);
      const horizFwdZ = Math.sin(this.tpsYawSmooth);
      const backDist = 11.2 / this.camZoom;
      const camX = wp.x - horizFwdX * backDist;
      const camZ = wp.z - horizFwdZ * backDist;
      const camY = Math.max(
        1.2,
        playerY + 3.0 + (1 - this.camZoom) * 1.8 - sinEl * backDist * 0.56,
      );

      const lookAhead = 28.0;
      const lookX = wp.x + cosEl * horizFwdX * lookAhead;
      const lookY = Math.max(0.6, playerY + 0.5 + sinEl * lookAhead);
      const lookZ = wp.z + cosEl * horizFwdZ * lookAhead;
      this.camera.position.set(camX, camY, camZ);
      this.camera.lookAt(lookX, lookY, lookZ);
      this.camera.updateMatrixWorld();
      return;
    }

    // 3. 俯瞰（TACTICAL）カメラ
    let desiredTargetX = 0;
    let desiredTargetY = 3.0;
    let desiredTargetZ = 0;
    if (player && player.alive) {
      const wp = arenaToWorld(player.x, player.y);
      desiredTargetX = wp.x * 0.45;
      desiredTargetY = clamp(player.z * WORLD_SCALE * 0.5, 1.5, 14);
      desiredTargetZ = wp.z * 0.45;
    }
    const baseDist = computeOverviewCameraDistance(
      this.camera.aspect,
      this.camPolar,
      this.camera.fov,
    );

    this.focusTarget.x += (desiredTargetX - this.focusTarget.x) * 0.12;
    this.focusTarget.y += (desiredTargetY - this.focusTarget.y) * 0.12;
    this.focusTarget.z += (desiredTargetZ - this.focusTarget.z) * 0.12;

    const dist = baseDist / this.camZoom;
    const horiz = Math.cos(this.camPolar) * dist;
    const camY = this.focusTarget.y + Math.sin(this.camPolar) * dist;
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
    const outer = isKill ? 19 : 14;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = isKill ? '#fb7185' : '#f8fafc';
    ctx.lineWidth = isKill ? 2.5 : 1.8;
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

  private renderRadarMinimap(
    ctx: CanvasRenderingContext2D,
    state: BattleState,
    width: number,
    height: number,
  ): void {
    const size = Math.round(clamp(Math.min(width, height) * 0.19, 64, 88));
    const rx = width - size - 10;
    const ry = 44;
    const scaleX = size / ARENA_WIDTH;
    const scaleY = size / ARENA_HEIGHT;

    ctx.save();
    ctx.fillStyle = 'rgba(7, 13, 21, 0.48)';
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.28)';
    ctx.lineWidth = 1;
    ctx.fillRect(rx, ry, size, size);
    ctx.strokeRect(rx + 0.5, ry + 0.5, size - 1, size - 1);

    ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
    for (const c of state.mission.covers) {
      ctx.fillRect(
        rx + c.x * scaleX,
        ry + c.y * scaleY,
        Math.max(2, c.w * scaleX),
        Math.max(2, c.h * scaleY),
      );
    }

    ctx.fillStyle = '#fb923c';
    for (const p of state.projectiles) {
      if (p.kind !== 'missile' && p.kind !== 'loitering' && p.kind !== 'rocket') continue;
      ctx.fillRect(rx + p.x * scaleX - 1, ry + p.y * scaleY - 1, 2, 2);
    }

    const player = state.drones.find((d) => d.team === 'player');
    const lockedId = player?.targetId ?? null;
    const playerZ = player?.z ?? 24;

    for (const d of state.drones) {
      if (!d.alive || d.team !== 'enemy') continue;
      const ex = rx + d.x * scaleX;
      const ey = ry + d.y * scaleY;
      const isLocked = d.id === lockedId;
      ctx.fillStyle = isLocked ? '#fde047' : '#fb7185';
      ctx.beginPath();
      ctx.arc(ex, ey, isLocked ? 2.8 : 2.2, 0, Math.PI * 2);
      ctx.fill();

      // 高度差が ±3.5m 以上ある敵には極小の高低マーカー（▲/▼）を表示
      const dzM = (d.z - playerZ) * WORLD_SCALE;
      if (Math.abs(dzM) >= 3.5) {
        const up = dzM > 0;
        const cx = ex + 4.5;
        const cy = ey;
        ctx.beginPath();
        if (up) {
          ctx.moveTo(cx, cy - 2.6);
          ctx.lineTo(cx - 2.2, cy + 1.6);
          ctx.lineTo(cx + 2.2, cy + 1.6);
        } else {
          ctx.moveTo(cx, cy + 2.6);
          ctx.lineTo(cx - 2.2, cy - 1.6);
          ctx.lineTo(cx + 2.2, cy - 1.6);
        }
        ctx.closePath();
        ctx.fill();
      }
    }

    if (player && player.alive) {
      const px = rx + player.x * scaleX;
      const py = ry + player.y * scaleY;
      ctx.fillStyle = 'rgba(34, 211, 238, 0.14)';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.arc(px, py, size * 0.28, player.angle - 0.5, player.angle + 0.5);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(px, py, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private renderLeadIndicator2d(
    ctx: CanvasRenderingContext2D,
    player: DroneEntity,
    lockedEnemy: DroneEntity,
    enemyScreenX: number,
    enemyScreenY: number,
    width: number,
    height: number,
  ): void {
    const lead = computeLeadPoint(player, lockedEnemy);
    const wp = arenaToWorld(lead.x, lead.y);
    this.projWorldVec.set(wp.x, lead.z * WORLD_SCALE, wp.z);
    const proj = projectWorldToScreen(this.projWorldVec, this.camera, width, height);
    if (!proj.onScreen) return;

    const distPx = Math.hypot(proj.sx - enemyScreenX, proj.sy - enemyScreenY);
    if (distPx < 6) return;

    ctx.save();
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(enemyScreenX, enemyScreenY);
    ctx.lineTo(proj.sx, proj.sy);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(proj.sx, proj.sy, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(proj.sx, proj.sy, 1.8, 0, Math.PI * 2);
    ctx.fill();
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
      this.renderRadarMinimap(ctx, state, width, height);
      return;
    }

    // 追従 TPS / 俯瞰モード HUD
    const isTps = this.cameraMode === 'follow' && Boolean(player && player.alive);
    if (isTps && player) {
      this.renderTpsActionOsd(ctx, state, player, width, height);
      this.renderRadarMinimap(ctx, state, width, height);
      return;
    }

    for (const drone of state.drones) {
      if (!drone.alive) continue;
      const wp = arenaToWorld(drone.x, drone.y);
      this.projWorldVec.set(wp.x, drone.z * WORLD_SCALE + 1.9, wp.z);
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
    this.renderRadarMinimap(ctx, state, width, height);
  }

  private renderTpsActionOsd(
    ctx: CanvasRenderingContext2D,
    state: BattleState,
    player: DroneEntity,
    width: number,
    height: number,
  ): void {
    // 3D銃口延長線上の照準点を投影して TPS レティクルを表示
    const pwp = arenaToWorld(player.x, player.y);
    const aimDistWorld = 34;
    const cosEl = Math.cos(player.aimPitch);
    this.projWorldVec.set(
      pwp.x + cosEl * Math.cos(player.angle) * aimDistWorld,
      Math.max(0.4, player.z * WORLD_SCALE + Math.sin(player.aimPitch) * aimDistWorld),
      pwp.z + cosEl * Math.sin(player.angle) * aimDistWorld,
    );
    const aimProj = projectWorldToScreen(this.projWorldVec, this.camera, width, height);
    const rx = aimProj.onScreen ? aimProj.sx : width * 0.5;
    const ry = aimProj.onScreen ? aimProj.sy : height * 0.44;

    const isOverdrive = state.overdriveActiveTimer > 0;
    const spreadRad = getEffectiveSpreadRad(player) * (isOverdrive ? 0.45 : 1.0);
    const bloomRadius = clamp(11 + spreadRad * 95 + player.recoilAnim * 8, 11, 46);

    ctx.save();
    ctx.strokeStyle = isOverdrive ? '#67e8f9' : 'rgba(34, 211, 238, 0.85)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash(isOverdrive ? [] : [4, 4]);
    ctx.beginPath();
    ctx.arc(rx, ry, bloomRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(rx - 9, ry);
    ctx.lineTo(rx - 3, ry);
    ctx.moveTo(rx + 3, ry);
    ctx.lineTo(rx + 9, ry);
    ctx.moveTo(rx, ry - 9);
    ctx.lineTo(rx, ry - 3);
    ctx.moveTo(rx, ry + 3);
    ctx.lineTo(rx, ry + 9);
    ctx.stroke();
    ctx.restore();

    this.renderHitMarker2d(ctx, state, rx, ry);
    this.renderEnemyBrackets2d(ctx, state, player, width, height);
    this.renderCallouts2d(ctx, state, width, height);
  }

  private renderEnemyBrackets2d(
    ctx: CanvasRenderingContext2D,
    state: BattleState,
    player: DroneEntity,
    width: number,
    height: number,
  ): void {
    const cx = width * 0.5;
    const cy = height * 0.5;
    const edgeMarginX = 44;
    const edgeMarginY = 48;

    for (const enemy of state.drones) {
      if (!enemy.alive || enemy.team !== 'enemy') continue;
      const wp = arenaToWorld(enemy.x, enemy.y);
      this.projWorldVec.set(wp.x, enemy.z * WORLD_SCALE, wp.z);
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
      const distUnits = Math.hypot(
        enemy.x - player.x,
        enemy.y - player.y,
        enemy.z - player.z,
      );
      const distM = Math.max(1, Math.round(distUnits * WORLD_SCALE));
      const dzM = Math.round((enemy.z - player.z) * WORLD_SCALE);
      const altArrow = dzM >= 4 ? ' ▲' : dzM <= -4 ? ' ▼' : '';

      if (proj.onScreen) {
        const boxHalf = clamp(420 / Math.max(16, distUnits * WORLD_SCALE + 6), 11, 30);
        const cornerLen = Math.max(4, boxHalf * 0.38);
        const ex = proj.sx;
        const ey = proj.sy;

        ctx.save();
        ctx.strokeStyle = isLocked ? 'rgba(34, 211, 238, 0.85)' : 'rgba(251, 113, 133, 0.65)';
        ctx.lineWidth = isLocked ? 1.5 : 1.0;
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

        ctx.fillStyle = isLocked ? '#a5f3fc' : 'rgba(253, 164, 175, 0.85)';
        ctx.font = 'bold 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${distM}m${altArrow}`, ex, ey - boxHalf - 4);

        const barW = Math.max(26, boxHalf * 1.8);
        const bx = ex - barW * 0.5;
        const by = ey + boxHalf + 4;
        const hpRatio = clamp(enemy.hp / enemy.maxHp, 0, 1);
        ctx.fillStyle = 'rgba(8, 13, 18, 0.72)';
        ctx.fillRect(bx, by, barW, 3);
        ctx.fillStyle = '#fb7185';
        ctx.fillRect(bx, by, barW * hpRatio, 3);
        ctx.restore();

        if (isLocked) {
          this.renderLeadIndicator2d(ctx, player, enemy, ex, ey, width, height);
        }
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
        ctx.fillStyle = isLocked ? 'rgba(34, 211, 238, 0.85)' : 'rgba(251, 113, 133, 0.65)';
        ctx.beginPath();
        ctx.moveTo(7, 0);
        ctx.lineTo(-4, -4);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-4, 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  }

  private renderFpvCockpitOsd(
    ctx: CanvasRenderingContext2D,
    state: BattleState,
    player: DroneEntity,
    _pose: FpvCameraPose,
    width: number,
    height: number,
  ): void {
    const cx = width * 0.5;
    const cy = height * 0.5;
    const minDim = Math.min(width, height);
    const isOverdrive = state.overdriveActiveTimer > 0;
    const isBoosting = player.boostIntensity > 0.25;
    const heatRatio = player.heat / Math.max(1, player.stats.heatCapacity);

    // 1. 被弾赤ビネット＋グリッチ（被弾時のみ）
    if (state.playerDamageFlash > 0) {
      const dmgAlpha = clamp(state.playerDamageFlash / 0.35, 0, 1);
      const redGrad = ctx.createRadialGradient(cx, cy, minDim * 0.28, cx, cy, Math.hypot(cx, cy));
      redGrad.addColorStop(0, 'rgba(239, 68, 68, 0)');
      redGrad.addColorStop(1, `rgba(239, 68, 68, ${(0.4 * dmgAlpha).toFixed(3)})`);
      ctx.fillStyle = redGrad;
      ctx.fillRect(0, 0, width, height);

      ctx.save();
      const bars = Math.ceil(3 * dmgAlpha);
      for (let i = 0; i < bars; i++) {
        const gy = ((Math.sin(state.elapsed * 97 + i * 19.3) * 0.5 + 0.5) * height) | 0;
        ctx.fillStyle = `rgba(239, 68, 68, ${(0.22 * dmgAlpha).toFixed(3)})`;
        ctx.fillRect(0, gy, width, 2);
      }
      ctx.restore();
    }

    // 2. 過熱警告エッジ（過熱・危険時のみ）
    if (player.overheated || heatRatio >= 0.85) {
      const pulse = 0.45 + Math.sin(state.elapsed * 14) * 0.35;
      ctx.save();
      ctx.strokeStyle = player.overheated
        ? `rgba(239, 68, 68, ${(0.65 * pulse).toFixed(3)})`
        : `rgba(245, 158, 11, ${(0.45 * pulse).toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.strokeRect(3, 3, width - 6, height - 6);
      ctx.restore();
    }

    // 3. ブースト／オーバードライブ時の微細スピードライン
    if (isOverdrive || isBoosting) {
      ctx.save();
      ctx.strokeStyle = isOverdrive
        ? 'rgba(34, 211, 238, 0.22)'
        : 'rgba(245, 158, 11, 0.16)';
      ctx.lineWidth = 1.1;
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2;
        const r0 = minDim * 0.44;
        const r1 = Math.hypot(cx, cy);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
        ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
        ctx.stroke();
      }
      if (isOverdrive) {
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(2, 2, width - 4, height - 4);
      }
      ctx.restore();
    }

    // 4. すっきりした中央クロスヘア＆散布リング（姿勢安定度を視覚表現）
    const spreadRad = getEffectiveSpreadRad(player) * (isOverdrive ? 0.45 : 1.0);
    const bloomRadius = clamp(11 + spreadRad * 95 + player.recoilAnim * 8, 11, 46);
    const reticleColor = isOverdrive
      ? 'rgba(103, 232, 249, 0.92)'
      : player.stability >= 70
        ? 'rgba(34, 211, 238, 0.78)'
        : player.stability >= 45
          ? 'rgba(245, 158, 11, 0.85)'
          : 'rgba(239, 68, 68, 0.9)';

    ctx.save();
    ctx.strokeStyle = reticleColor;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, bloomRadius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = player.muzzleFlash > 0 ? '#fde68a' : 'rgba(241, 245, 249, 0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy);
    ctx.lineTo(cx - 3, cy);
    ctx.moveTo(cx + 3, cy);
    ctx.lineTo(cx + 8, cy);
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx, cy - 3);
    ctx.moveTo(cx, cy + 3);
    ctx.lineTo(cx, cy + 8);
    ctx.stroke();

    ctx.fillStyle = player.muzzleFlash > 0 ? '#fde68a' : '#22d3ee';
    ctx.beginPath();
    ctx.arc(cx, cy, 1.6, 0, Math.PI * 2);
    ctx.fill();

    if (player.overheated) {
      ctx.fillStyle = '#ef4444';
      ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('OVERHEAT', cx, cy + bloomRadius + 14);
    }
    ctx.restore();

    this.renderHitMarker2d(ctx, state, cx, cy);
    this.renderEnemyBrackets2d(ctx, state, player, width, height);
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
      const lift = (1 - c.life / c.maxLife) * 2.0;
      this.projWorldVec.set(wp.x, c.z * WORLD_SCALE + 1.4 + lift, wp.z);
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
          Math.hypot(next.x - this.dragStartPos.x, next.y - this.dragStartPos.y) > 8
        ) {
          this.dragMoved = true;
        }
        if (this.dragMoved) {
          if (this.cameraMode === 'fpv' || this.cameraMode === 'follow') {
            // 右画面ドラッグで機首を3Dダイレクト旋回＋仰角チルト！
            this.onAimDelta?.(dx * 0.0056, -dy * 0.0042);
          } else {
            this.camAzimuth = clamp(this.camAzimuth - dx * 0.007, -0.85, 0.85);
            this.camPolar = clamp(this.camPolar + dy * 0.006, 0.46, 1.2);
          }
        }
      } else if (this.activePointers.size === 2) {
        const dist = this.computePinchDistance();
        if (this.prevPinchDist > 4 && dist > 4) {
          const ratio = dist / this.prevPinchDist;
          this.camZoom = clamp(this.camZoom * ratio, 0.65, 1.85);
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
        this.camZoom = clamp(this.camZoom * factor, 0.65, 1.85);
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

    const maxRadiusPx = this.cameraMode === 'overview' ? 38 : 54;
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

  public getCanvasElement(): HTMLCanvasElement {
    return this.webglCanvas;
  }

  public toggleCameraMode(): CameraMode {
    if (this.cameraMode === 'fpv') {
      this.cameraMode = 'follow';
      this.tpsInitialized = false;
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
    this.tpsInitialized = false;
    this.tpsPitchSmooth = 0;
  }

  public resetCamera(): void {
    this.camAzimuth = 0.0;
    this.camPolar = 0.84;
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
        this.composer,
      );
      this.updateCamera(state);
      if (this.currentEnv === 'urban' && this.plateauCity) {
        this.plateauCity.update(this.camera, this.renderer, 1 / 60);
      }
      if (this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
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
// 2. カスタム・ホーム画面用 高精細 PBR 3D ターンテーブル
// ============================================================
export class CustomPreview3D {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null;
  private composer: EffectComposer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private turntable = new THREE.Group();
  private techRing: THREE.Object3D | null = null;
  private dustMotes: THREE.Points | null = null;
  private rig: DroneMeshRig | null = null;
  private loadoutKey = '';
  private screenOffsetX: number;

  private userAngle = -Math.PI / 5;
  private userPitch = 0.34;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private elapsed = 0;

  constructor(canvas: HTMLCanvasElement, options: { screenOffsetX?: number } = {}) {
    this.canvas = canvas;
    this.screenOffsetX = options.screenOffsetX ?? 0;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070e1a);
    this.scene.fog = new THREE.FogExp2(0x0a1524, 0.022);
    this.scene.add(buildAtmosphericSkyDome(0x040812, 0x0b1729, 0x18314f, 44));

    this.camera = new THREE.PerspectiveCamera(36, 1.8, 0.2, 80);
    this.renderer = createSafeWebGLRenderer(canvas);
    if (this.renderer) {
      this.scene.environment = buildProceduralEnvironmentMap(this.renderer, 'showroom');
      this.composer = createHdrBloomComposer(this.renderer, this.scene, this.camera, 0.42, 0.5, 0.92);
    }
    const light = addStandardLights(this.scene, true);
    light.position.set(8, 14, 10);
    light.intensity = 2.35;
    light.shadow.camera.left = -8;
    light.shadow.camera.right = 8;
    light.shadow.camera.top = 8;
    light.shadow.camera.bottom = -8;
    light.shadow.camera.near = 1;
    light.shadow.camera.far = 40;
    light.shadow.mapSize.set(2048, 2048);

    // シネマティック床下シアンアップライト＋逆光スポット＋暖色リム
    const underLight = new THREE.PointLight(0x38bdf8, 6.5, 11, 1.8);
    underLight.position.set(0, 0.35, 0);
    const rimSpot = new THREE.SpotLight(0x22d3ee, 18, 24, 0.55, 0.65, 1.2);
    rimSpot.position.set(-6, 7.5, -6.5);
    rimSpot.target.position.set(0, 1.6, 0);
    const warmEdge = new THREE.PointLight(0xf59e0b, 7.5, 16, 1.5);
    warmEdge.position.set(5.5, 2.2, -4.5);
    this.scene.add(underLight, rimSpot, rimSpot.target, warmEdge);

    const tex = getSharedTextures();
    // 多層メカ発進ターンテーブル（ミラーメタリック＋法線マップ＋HDR発光リング）
    const basePlinth = new THREE.Mesh(
      new THREE.CylinderGeometry(3.45, 3.85, 0.22, 48),
      new THREE.MeshStandardMaterial({
        color: 0x1b2636,
        roughness: 0.34,
        metalness: 0.82,
        map: tex.armorMetal.map ?? undefined,
        normalMap: tex.armorMetal.normalMap ?? undefined,
      }),
    );
    basePlinth.position.y = -0.24;
    basePlinth.receiveShadow = true;

    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(2.96, 3.18, 0.16, 48),
      new THREE.MeshPhysicalMaterial({
        color: 0x2f3e52,
        roughness: 0.24,
        metalness: 0.78,
        clearcoat: 0.65,
        clearcoatRoughness: 0.18,
        map: tex.armorMetal.map ?? undefined,
        normalMap: tex.armorMetal.normalMap ?? undefined,
      }),
    );
    pad.position.y = -0.08;
    pad.receiveShadow = true;

    const outerGlowRing = new THREE.Mesh(
      new THREE.RingGeometry(2.86, 2.98, 64),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0x22d3ee).multiplyScalar(1.9),
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    outerGlowRing.rotation.x = -Math.PI / 2;
    outerGlowRing.position.y = 0.015;

    // 回転するホログラム方位目盛りリング
    const techGroup = new THREE.Group();
    techGroup.position.y = 0.025;
    const tickMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x38bdf8).multiplyScalar(1.5),
      transparent: true,
      opacity: 0.72,
      toneMapped: false,
    });
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2;
      const isMajor = i % 6 === 0;
      const tick = new THREE.Mesh(
        new THREE.BoxGeometry(isMajor ? 0.34 : 0.16, 0.015, isMajor ? 0.06 : 0.03),
        tickMat,
      );
      tick.position.set(Math.cos(ang) * 2.45, 0, Math.sin(ang) * 2.45);
      tick.rotation.y = -ang;
      techGroup.add(tick);
    }
    this.techRing = techGroup;

    // 4基のハンガー固定アンカーパイロン
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x243142,
      roughness: 0.38,
      metalness: 0.78,
    });
    const beaconMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xf59e0b).multiplyScalar(1.8),
      toneMapped: false,
    });
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const px = Math.cos(ang) * 3.45;
      const pz = Math.sin(ang) * 3.45;
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.32), pylonMat);
      pylon.position.set(px, 0.06, pz);
      pylon.rotation.y = -ang;
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.24), beaconMat);
      lamp.position.set(px - Math.cos(ang) * 0.2, 0.2, pz - Math.sin(ang) * 0.2);
      lamp.rotation.y = -ang;
      this.scene.add(pylon, lamp);
    }

    const deck = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 36),
      new THREE.MeshStandardMaterial({
        color: 0x5c7088,
        roughness: 0.42,
        metalness: 0.58,
        map: tex.hangarFloor.map ?? undefined,
        normalMap: tex.hangarFloor.normalMap ?? undefined,
        roughnessMap: tex.hangarFloor.roughnessMap ?? undefined,
      }),
    );
    deck.rotation.x = -Math.PI / 2;
    deck.position.y = -0.35;
    deck.receiveShadow = true;

    // ハンガー大気ダストモート
    const moteCount = 140;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const a = ((i * 53.7) % 1) * Math.PI * 2;
      const rad = 1.2 + ((i * 31.3) % 1) * 7.5;
      motePos[i * 3] = Math.cos(a) * rad;
      motePos[i * 3 + 1] = 0.2 + ((i * 19.1) % 1) * 4.8;
      motePos[i * 3 + 2] = Math.sin(a) * rad;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    this.dustMotes = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({
        color: 0xbae6fd,
        size: 0.055,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

    this.scene.add(basePlinth, pad, outerGlowRing, techGroup, deck, this.dustMotes, this.turntable);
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
    const key = getLoadoutKey(loadout);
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
      this.userAngle += dt * 0.45;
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

    if (this.techRing) {
      this.techRing.rotation.y = this.elapsed * 0.22;
    }
    if (this.dustMotes) {
      this.dustMotes.rotation.y = -this.elapsed * 0.045;
      this.dustMotes.position.y = Math.sin(this.elapsed * 0.6) * 0.14;
    }

    if (this.renderer) {
      syncWebGLSize(this.renderer, this.camera, this.canvas, this.composer);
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
      1.85 + Math.sin(this.userPitch) * dist,
      Math.sin(this.userAngle) * horiz + shiftZ,
    );
    this.camera.lookAt(shiftX, 1.85, shiftZ);

    if (this.renderer) {
      if (this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    }
  }
}

// ============================================================
// 3. 姿勢制御タブ用 高精細 3D 試射ベンチ ＋ PLATEAU 実在都市テスト飛行
// ============================================================
export class DryFireBench3D {
  private webglCanvas: HTMLCanvasElement;
  private graphCanvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null;
  private composer: EffectComposer | null = null;
  private scene: THREE.Scene;
  private fog: THREE.FogExp2;
  private camera: THREE.PerspectiveCamera;
  private keyLight: THREE.DirectionalLight;
  private benchFloor: THREE.Mesh;
  private urbanGroup = new THREE.Group();
  private plateauCity: PlateauCityLayer | null = null;
  private rig: DroneMeshRig | null = null;
  private loadoutKey = '';
  private elapsed = 0;

  private envMode: BenchEnvMode = 'bench';
  private cameraView: BenchCameraView = 'follow';
  private fpvSmooth: FpvSmoothState = { yaw: 0, pitch: 0, roll: 0, initialized: false };

  constructor(webglCanvas: HTMLCanvasElement, graphCanvas: HTMLCanvasElement) {
    this.webglCanvas = webglCanvas;
    this.graphCanvas = graphCanvas;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x09111b);
    this.fog = new THREE.FogExp2(0x0b1626, 0.0);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(38, 1.5, 0.2, 80);
    this.renderer = createSafeWebGLRenderer(webglCanvas);
    if (this.renderer) {
      this.scene.environment = buildProceduralEnvironmentMap(this.renderer, 'showroom');
      this.composer = createHdrBloomComposer(this.renderer, this.scene, this.camera, 0.38, 0.46, 0.94);
    }
    this.keyLight = addStandardLights(this.scene, true);
    this.keyLight.position.set(8, 14, 10);
    this.keyLight.shadow.mapSize.set(1024, 1024);

    const tex = getSharedTextures();
    this.benchFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 24),
      new THREE.MeshStandardMaterial({
        color: 0x7c8ea0,
        roughness: 0.52,
        metalness: 0.5,
        map: tex.hangarFloor.map ?? undefined,
        normalMap: tex.hangarFloor.normalMap ?? undefined,
        roughnessMap: tex.hangarFloor.roughnessMap ?? undefined,
      }),
    );
    this.benchFloor.rotation.x = -Math.PI / 2;
    this.benchFloor.receiveShadow = true;
    this.scene.add(this.benchFloor);

    // 実在都市テスト飛行用スカイドーム＆グラウンド
    this.urbanGroup.add(buildAtmosphericSkyDome(0x050e22, 0x0f2442, 0x24496e, 720));
    const urbanRoad = new THREE.Mesh(
      new THREE.PlaneGeometry(540, 540),
      new THREE.MeshStandardMaterial({
        color: 0x131d2b,
        roughness: 0.85,
        metalness: 0.2,
      }),
    );
    urbanRoad.rotation.x = -Math.PI / 2;
    urbanRoad.position.y = -0.1;
    urbanRoad.receiveShadow = true;

    const urbanGrid = new THREE.GridHelper(360, 36, 0x38bdf8, 0x17283d);
    urbanGrid.position.y = 0.05;
    const gmats = Array.isArray(urbanGrid.material) ? urbanGrid.material : [urbanGrid.material];
    for (const m of gmats) {
      m.transparent = true;
      m.opacity = 0.28;
    }
    this.urbanGroup.add(urbanRoad, urbanGrid);
    this.urbanGroup.visible = false;
    this.scene.add(this.urbanGroup);

    this.camera.position.set(2.4, 4.4, 5.8);
    this.camera.lookAt(1.2, 1.35, 0);
  }

  public setEnvMode(mode: BenchEnvMode): void {
    if (this.envMode === mode) return;
    this.envMode = mode;
    const isCity = mode === 'plateau';
    this.benchFloor.visible = !isCity;
    this.urbanGroup.visible = isCity;
    this.fpvSmooth.initialized = false;

    if (isCity) {
      if (!this.plateauCity) {
        this.plateauCity = new PlateauCityLayer({
          scale: 0.65,
          clearCenterHalfSize: 48,
          errorTarget: 18,
        });
        this.urbanGroup.add(this.plateauCity.root);
      }
      (this.scene.background as THREE.Color).setHex(0x0c1728);
      this.fog.color.setHex(0x0c1728);
      this.fog.density = 0.0021;
      this.camera.far = 920;
      this.camera.fov = this.cameraView === 'fpv' ? 68 : 54;
    } else {
      (this.scene.background as THREE.Color).setHex(0x09111b);
      this.fog.density = 0.0;
      this.camera.far = 80;
      this.camera.fov = 38;
      this.camera.rotation.order = 'XYZ';
    }
    this.camera.updateProjectionMatrix();
  }

  public getEnvMode(): BenchEnvMode {
    return this.envMode;
  }

  public setCameraView(view: BenchCameraView): void {
    this.cameraView = view;
    this.fpvSmooth.initialized = false;
    if (this.envMode === 'plateau') {
      this.camera.fov = view === 'fpv' ? 68 : 54;
      this.camera.updateProjectionMatrix();
    }
  }

  public getCameraView(): BenchCameraView {
    return this.cameraView;
  }

  public getPlateauStatusLabel(): string | null {
    if (this.envMode !== 'plateau' || !this.plateauCity) return null;
    return this.plateauCity.getStatusLabel();
  }

  public setLoadout(loadout: Loadout): void {
    const key = getLoadoutKey(loadout);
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

    if (this.renderer) {
      syncWebGLSize(this.renderer, this.camera, this.webglCanvas, this.composer);
    }

    if (this.envMode === 'plateau') {
      const stats = computeStats(sim.loadout, sim.control);
      const flight = computeUrbanFlightPose(
        this.elapsed,
        stats.maxSpeed,
        stats.agilityFactor,
      );
      const totalYaw = wrapAngle(flight.yaw + sim.angle * 0.5);
      const totalPitch = clamp(flight.flightPitch + sim.pitch, -0.45, 0.45);
      const totalRoll = clamp(flight.bankRoll + sim.roll, -0.52, 0.52);

      if (this.rig) {
        if (this.rig.aimCone) this.rig.aimCone.visible = false;
        this.rig.shadowDisc.visible = false;
        updateDroneRigVisuals(this.rig, {
          worldX: flight.x,
          worldZ: flight.z,
          angle: totalYaw,
          pitch: totalPitch,
          roll: totalRoll,
          recoilAnim: sim.recoilAnim,
          muzzleFlash: sim.muzzleFlash,
          hitFlash: 0,
          thrustIntensity: 0.85,
          boostIntensity: sim.active ? 0.35 : 0,
          rcsLeftPulse: totalRoll > 0.14 || sim.omega > 0.15 ? 0.7 : 0,
          rcsRightPulse: totalRoll < -0.14 || sim.omega < -0.15 ? 0.7 : 0,
          stability: sim.stability,
          heatRatio: 0.25,
          overheated: false,
          overdrive: false,
          cooling: false,
          spreadRad,
          elapsed: this.elapsed,
          alive: true,
        });
        this.rig.root.position.y = flight.y;
        if (this.cameraView === 'fpv') {
          this.rig.root.visible = false;
        }
      }

      if (this.cameraView === 'fpv') {
        const gimbal = 1 - stats.controlSkillFactor * 0.72;
        const desiredPitch = clamp(-0.06 + totalPitch * 0.65 * gimbal + sim.recoilAnim * 0.045 * gimbal, -0.26, 0.26);
        const desiredRoll = clamp(totalRoll * 0.58 * gimbal, -0.28, 0.28);
        if (!this.fpvSmooth.initialized) {
          this.fpvSmooth.yaw = totalYaw;
          this.fpvSmooth.pitch = desiredPitch;
          this.fpvSmooth.roll = desiredRoll;
          this.fpvSmooth.initialized = true;
        } else {
          this.fpvSmooth.yaw = wrapAngle(
            this.fpvSmooth.yaw + wrapAngle(totalYaw - this.fpvSmooth.yaw) * 0.35,
          );
          this.fpvSmooth.pitch += (desiredPitch - this.fpvSmooth.pitch) * 0.32;
          this.fpvSmooth.roll += (desiredRoll - this.fpvSmooth.roll) * 0.32;
        }

        const noseOff = 1.65;
        this.camera.position.set(
          flight.x + Math.cos(totalYaw) * noseOff,
          flight.y + 1.85,
          flight.z + Math.sin(totalYaw) * noseOff,
        );
        this.camera.rotation.order = 'YXZ';
        this.camera.rotation.set(
          this.fpvSmooth.pitch,
          -this.fpvSmooth.yaw - Math.PI / 2,
          -this.fpvSmooth.roll,
        );
      } else {
        this.camera.rotation.order = 'XYZ';
        const fwdX = Math.cos(totalYaw);
        const fwdZ = Math.sin(totalYaw);
        const backDist = 11.5;
        this.camera.position.set(
          flight.x - fwdX * backDist,
          flight.y + 4.4,
          flight.z - fwdZ * backDist,
        );
        this.camera.lookAt(
          flight.x + fwdX * 18,
          flight.y + 1.4,
          flight.z + fwdZ * 18,
        );
      }

      this.camera.updateMatrixWorld();
      if (this.plateauCity) {
        this.plateauCity.update(this.camera, this.renderer, dt);
      }
    } else {
      if (this.rig) {
        this.rig.root.position.y = 0;
        this.rig.shadowDisc.visible = true;
        if (this.rig.aimCone) this.rig.aimCone.visible = true;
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

      const scale = computeDryFireCameraScale(this.camera.aspect);
      this.camera.rotation.order = 'XYZ';
      this.camera.position.set(1.1 + 1.3 * scale, 1.25 + 3.15 * scale, 5.8 * scale);
      this.camera.lookAt(1.1, 1.25, 0);
    }

    if (this.renderer) {
      if (this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    }

    this.renderGraphOverlay(sim);
  }

  private renderGraphOverlay(sim: DryFireSim): void {
    const rect = this.graphCanvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    const ctx = sync2dOverlayCanvas(this.graphCanvas, width, height);
    if (!ctx) return;

    ctx.fillStyle = 'rgba(10, 16, 25, 0.88)';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

    // ゼロ基準線（ピッチ角 θ = 0°）
    const midY = height * 0.55;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();
    ctx.setLineDash([]);

    // 安定度波形（シアン）
    ctx.strokeStyle = sim.stability >= 70 ? '#38bdf8' : '#fb7185';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const len = sim.history.length;
    for (let i = 0; i < len; i++) {
      const px = (i / Math.max(1, len - 1)) * width;
      const py = height * (1 - (sim.history[i] / 100) * 0.82 - 0.06);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // ピッチ角応答波形 θ(t)（アンバー：減衰比 ζ によるリンギング／臨界減衰を可視化）
    const pLen = sim.pitchHistory.length;
    if (pLen > 1) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < pLen; i++) {
        const px = (i / Math.max(1, pLen - 1)) * width;
        const normPitch = clamp(sim.pitchHistory[i] / 0.34, -1, 1);
        const py = midY - normPitch * (height * 0.36);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    const pitchDeg = (sim.pitch * 180) / Math.PI;
    const sign = pitchDeg >= 0 ? '+' : '';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`Stab ${Math.round(sim.stability)}%`, 6, 12);
    ctx.fillStyle = '#fde68a';
    ctx.textAlign = 'right';
    ctx.fillText(`θ ${sign}${pitchDeg.toFixed(1)}°`, width - 6, 12);
  }
}
