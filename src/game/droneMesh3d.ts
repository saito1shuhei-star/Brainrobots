import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MOTORS, WEAPONS } from '../data/parts';
import { getSharedTextures, type PbrTextureSet } from './textures3d';
import type { FrameId, Loadout, Team, WeaponId } from './types';

export type AnimatedLimbKind =
  | 'legL'
  | 'legR'
  | 'armL'
  | 'armR'
  | 'quadLeg'
  | 'insectLeg'
  | 'spiderLeg'
  | 'heavyLeg'
  | 'insectWingL'
  | 'insectWingR'
  | 'avianWingL'
  | 'avianWingR'
  | 'batWingL'
  | 'batWingR'
  | 'binderUL'
  | 'binderUR'
  | 'binderLL'
  | 'binderLR'
  | 'tail'
  | 'antenna';

export interface AnimatedLimbRef {
  obj: THREE.Object3D;
  kind: AnimatedLimbKind;
  phase: number;
  baseRotX: number;
  baseRotY: number;
  baseRotZ: number;
}

export interface DroneMeshRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  weaponGroup: THREE.Group;
  shadowDisc: THREE.Mesh;
  muzzleFlash: THREE.Mesh;
  thrustPlumes: THREE.Mesh[];
  rcsLeftPlumes: THREE.Mesh[];
  rcsRightPlumes: THREE.Mesh[];
  rotorMeshes: THREE.Object3D[];
  animatedLimbs: AnimatedLimbRef[];
  navStrobeMaterials: THREE.MeshBasicMaterial[];
  thermalMaterials: THREE.MeshStandardMaterial[];
  bodyMaterials: THREE.MeshStandardMaterial[];
  aimCone: THREE.Mesh | null;
  baseWeaponX: number;
  baseHoverY: number;
}

export interface DroneVisualUpdate {
  worldX: number;
  worldY?: number;
  worldZ: number;
  angle: number;
  pitch: number;
  roll: number;
  recoilAnim: number;
  muzzleFlash: number;
  hitFlash: number;
  thrustIntensity: number;
  boostIntensity?: number;
  rcsLeftPulse: number;
  rcsRightPulse: number;
  stability: number;
  heatRatio: number;
  overheated: boolean;
  overdrive: boolean;
  cooling: boolean;
  spreadRad: number;
  elapsed: number;
  alive: boolean;
}

interface ChassisMountSpec {
  singleWeaponPos: [number, number, number];
  twinWeaponPos: [number, number, number];
  backpackPos: [number, number, number];
  sensorPos: [number, number, number];
  batteryPos: [number, number, number];
  coolingPos: [number, number, number];
  navPos: [number, number, number];
  baseHoverY: number;
}

const TWIN_POD_WEAPONS = new Set<WeaponId>([
  'fpv_bomblet',
  'apkws_rocket',
  'mam_l_glide',
  'ba7_tandem',
  'brimstone_salvo',
  'micro_missile',
]);

const BASE_AIM_CONE_HALF_ANGLE = 0.22;

// ============================================================================
// 鳥山明 × ヴィンテージミリタリー 精密造形ヘルパー群
// （クリーンな曲面・立体3Dカメラ眼・リベット・ジャバラ・油圧・排気管）
// ============================================================================
function makeChunkyBox(
  w: number,
  h: number,
  d: number,
  radius = 0.08,
): RoundedBoxGeometry {
  const maxR = Math.min(w, h, d) * 0.45;
  return new RoundedBoxGeometry(w, h, d, 4, Math.min(radius, maxR));
}

function makeTubePipe(
  pts: [number, number, number][],
  radius: number,
  mat: THREE.Material,
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const geo = new THREE.TubeGeometry(curve, 16, radius, 12, false);
  return new THREE.Mesh(geo, mat);
}

/**
 * 立体3D光学カメラ眼（丸型金属ベゼル＋凸ガラスレンズ＋白いキャッチライト瞳）
 * 球体に埋まらず、あらゆる角度から愛嬌と精密さが見える実体構造
 */
function addCameraEye(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  radius: number,
  bezelMat: THREE.Material,
  lensMat: THREE.Material,
  catchLightMat: THREE.Material,
  rotY = 0,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;

  // 外側金属レンズ鏡筒
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.18, radius * 1.24, radius * 0.85, 20),
    bezelMat,
  );
  barrel.rotation.z = Math.PI / 2;

  // 正面の丸リングベゼル
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 1.06, radius * 0.16, 10, 22),
    bezelMat,
  );
  rim.rotation.y = Math.PI / 2;
  rim.position.x = radius * 0.36;

  // 温かく丸い凸光学レンズドーム
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.94, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
    lensMat,
  );
  dome.rotation.z = -Math.PI / 2;
  dome.position.x = radius * 0.16;

  // 愛嬌を生む小さな白いキャッチライト（ガラスの光の粒）
  const glint = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.24, 10, 8), catchLightMat);
  glint.position.set(radius * 0.98, radius * 0.26, -radius * 0.24);
  glint.userData.noShadow = true;

  g.add(barrel, rim, dome, glint);
  parent.add(g);
  return g;
}

/**
 * クリーンな凹型バイザーハウジング＋双光学カメラ眼（めり込み・Zファイティング完全ゼロ）
 */
function addDualEyeVisorUnit(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  eyeRadius: number,
  housingMat: THREE.Material,
  recessMat: THREE.Material,
  bezelMat: THREE.Material,
  lensMat: THREE.Material,
  catchLightMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  // 外枠の丸角バイザーカウル（前面にしっかり突出）
  const cowl = new THREE.Mesh(makeChunkyBox(0.16, height, width, height * 0.34), housingMat);
  // 内側の暗い光学ベイ背景
  const bay = new THREE.Mesh(
    makeChunkyBox(0.06, height * 0.72, width * 0.84, height * 0.26),
    recessMat,
  );
  bay.position.x = 0.065;

  g.add(cowl, bay);

  const eyeSpread = width * 0.23;
  for (const side of [-1, 1]) {
    addCameraEye(
      g,
      0.085,
      0,
      side * eyeSpread,
      eyeRadius,
      bezelMat,
      lensMat,
      catchLightMat,
      side * -0.06,
    );
  }

  parent.add(g);
  return g;
}

/** 丸型ドームリベット列 */
function addRivetRing(
  parent: THREE.Object3D,
  cx: number,
  cy: number,
  cz: number,
  ringR: number,
  count: number,
  rivetR: number,
  axis: 'x' | 'y' | 'z',
  mat: THREE.Material,
): void {
  const geo = new THREE.SphereGeometry(rivetR, 8, 6);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const m = new THREE.Mesh(geo, mat);
    if (axis === 'y') m.position.set(cx + Math.cos(a) * ringR, cy, cz + Math.sin(a) * ringR);
    else if (axis === 'x') m.position.set(cx, cy + Math.cos(a) * ringR, cz + Math.sin(a) * ringR);
    else m.position.set(cx + Math.cos(a) * ringR, cy + Math.sin(a) * ringR, cz);
    parent.add(m);
  }
}

/** 鳥山メカ定番：蛇腹（ジャバラ）ゴム関節ブーツ */
function addBellowsJoint(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  radius: number,
  rings: number,
  spacing: number,
  axis: 'x' | 'y' | 'z',
  rubberMat: THREE.Material,
): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const start = -((rings - 1) * spacing) * 0.5;
  for (let i = 0; i < rings; i++) {
    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(radius, spacing * 0.44, 10, 18),
      rubberMat,
    );
    if (axis === 'y') {
      torus.rotation.x = Math.PI / 2;
      torus.position.y = start + i * spacing;
    } else if (axis === 'x') {
      torus.rotation.y = Math.PI / 2;
      torus.position.x = start + i * spacing;
    } else {
      torus.position.z = start + i * spacing;
    }
    g.add(torus);
  }
  parent.add(g);
}

/** 軍用丸型ハッチ＋取っ手ハンドル＋リベット */
function addRoundHatch(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  radius: number,
  axis: 'x' | 'y',
  hatchMat: THREE.Material,
  ironMat: THREE.Material,
): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (axis === 'x') g.rotation.z = -Math.PI / 2;
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.92, radius, 0.08, 20), hatchMat);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.028, 8, 22), ironMat);
  rim.rotation.x = Math.PI / 2;
  const handle = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.34, 0.022, 8, 12, Math.PI),
    ironMat,
  );
  handle.position.set(0, 0.04, 0);
  g.add(lid, rim, handle);
  addRivetRing(g, 0, 0.045, 0, radius * 0.78, 8, 0.022, 'y', ironMat);
  parent.add(g);
}

/** 軍用マフラー排気煙突（丸みのあるサイレンサー＋黒スス先端） */
function addExhaustStack(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  height: number,
  radius: number,
  pipeMat: THREE.Material,
  sootMat: THREE.Material,
  tiltZ = 0.22,
): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.z = tiltZ;
  const muffler = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.4, radius * 1.4, height * 0.5, 14),
    pipeMat,
  );
  muffler.position.y = height * 0.3;
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 12), pipeMat);
  pipe.position.y = height * 0.5;
  const tip = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.12, radius * 1.05, height * 0.18, 12),
    sootMat,
  );
  tip.position.y = height;
  tip.rotation.z = 0.4;
  g.add(muffler, pipe, tip);
  parent.add(g);
}

/** 軍用ウィップ無線アンテナ（丸玉先端付き） */
function addWhipAntenna(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  height: number,
  ironMat: THREE.Material,
  tipMat: THREE.Material,
): void {
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 0.1, 10), ironMat);
  base.position.set(x, y, z);
  const whip = makeTubePipe(
    [
      [x, y + 0.03, z],
      [x - 0.04, y + height * 0.55, z],
      [x - 0.14, y + height, z],
    ],
    0.015,
    ironMat,
  );
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), tipMat);
  ball.position.set(x - 0.14, y + height, z);
  parent.add(base, whip, ball);
}

/** 精密油圧ダンパー（サテン鋼ロッド＋ガンメタルシリンダー＋真鍮カラー） */
function addHydraulicPiston(
  parent: THREE.Object3D,
  p1: [number, number, number],
  p2: [number, number, number],
  outerR: number,
  rodR: number,
  housingMat: THREE.Material,
  steelMat: THREE.Material,
  accentMat: THREE.Material,
): void {
  const a = new THREE.Vector3(...p1);
  const b = new THREE.Vector3(...p2);
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 0.02) return;

  const group = new THREE.Group();
  group.position.copy(a);
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());

  const sleeveLen = len * 0.56;
  const sleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(outerR, outerR * 1.06, sleeveLen, 10),
    housingMat,
  );
  sleeve.position.y = sleeveLen * 0.5;
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(outerR * 1.24, outerR * 1.24, len * 0.1, 10),
    accentMat,
  );
  collar.position.y = sleeveLen;
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(rodR, rodR, len * 0.92, 10), steelMat);
  rod.position.y = len * 0.5;
  const pinA = new THREE.Mesh(new THREE.SphereGeometry(outerR * 1.12, 8, 8), accentMat);
  const pinB = new THREE.Mesh(new THREE.SphereGeometry(outerR * 0.98, 8, 8), accentMat);
  pinB.position.y = len;

  group.add(sleeve, collar, rod, pinA, pinB);
  parent.add(group);
}

/** 軍用ドラム関節（丸型ボルト付きジョイント） */
function addMilitaryDrumJoint(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  radius: number,
  width: number,
  axis: 'x' | 'y' | 'z',
  ironMat: THREE.Material,
  accentMat: THREE.Material,
): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 18), ironMat);
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.04, 14),
    accentMat,
  );
  g.add(drum, cap);
  if (axis === 'z') g.rotation.x = Math.PI / 2;
  else if (axis === 'x') g.rotation.z = Math.PI / 2;
  parent.add(g);
}

function createAimConeGeometry(length: number, halfAngle: number): THREE.BufferGeometry {
  const segments = 14;
  const positions: number[] = [];
  for (let i = 0; i < segments; i++) {
    const a0 = -halfAngle + (i / segments) * (halfAngle * 2);
    const a1 = -halfAngle + ((i + 1) / segments) * (halfAngle * 2);
    positions.push(0, 0, 0);
    positions.push(Math.cos(a0) * length, 0, Math.sin(a0) * length);
    positions.push(Math.cos(a1) * length, 0, Math.sin(a1) * length);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/** 艶消し軍用マット PBR マテリアル（ギラつきゼロ・クリアコート不使用） */
function makeMilitaryMat(
  color: number,
  options: {
    roughness?: number;
    metalness?: number;
    emissive?: number;
    emissiveIntensity?: number;
    transparent?: boolean;
    opacity?: number;
    side?: THREE.Side;
    texSet?: PbrTextureSet;
    map?: THREE.Texture | null;
    normalScale?: number;
    envMapIntensity?: number;
    depthWrite?: boolean;
  } = {},
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.74,
    metalness: options.metalness ?? 0.14,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    side: options.side ?? THREE.FrontSide,
    envMapIntensity: options.envMapIntensity ?? 0.56,
    depthWrite: options.depthWrite ?? true,
  });
  if (options.map) {
    mat.map = options.map;
  } else if (options.texSet?.map) {
    mat.map = options.texSet.map;
  }
  if (options.texSet?.normalMap) {
    mat.normalMap = options.texSet.normalMap;
    const ns = options.normalScale ?? 0.6;
    mat.normalScale = new THREE.Vector2(ns, ns);
  } else if (options.texSet?.bumpMap) {
    mat.bumpMap = options.texSet.bumpMap;
    mat.bumpScale = 0.035;
  }
  if (options.texSet?.roughnessMap) {
    mat.roughnessMap = options.texSet.roughnessMap;
  }
  return mat;
}

function makePlumeMesh(color: number, radius: number, length: number): THREE.Mesh {
  const geo = new THREE.ConeGeometry(radius, length, 12);
  geo.rotateZ(Math.PI / 2);
  geo.translate(-length * 0.5, 0, 0);
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.baseColor = color;
  mesh.userData.noShadow = true;
  return mesh;
}

function makeRcsPlumeMesh(sideSign: number): THREE.Mesh {
  const geo = new THREE.ConeGeometry(0.1, 0.48, 8);
  geo.rotateX(sideSign > 0 ? Math.PI / 2 : -Math.PI / 2);
  geo.translate(0, 0, sideSign * 0.24);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xece6d6,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.noShadow = true;
  return mesh;
}

export function buildDroneModel3D(
  loadout: Loadout,
  team: Team,
  options: { includeAimCone?: boolean } = {},
): DroneMeshRig {
  const textures = getSharedTextures();
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.rotation.order = 'YXZ';
  root.add(bodyGroup);

  const isPlayer = team === 'player';

  // =========================================================================
  // 鳥山明 × ヴィンテージミリタリー 艶消しカラーパレット
  // 自機：落ち着いたオリーブセージ × サンドクリーム × 控えめな安全オレンジ × 鋳鉄ガンメタル
  // 敵機：レッドリボン赤錆 × デザートサンド × ダークスレート × マスタード黄土
  // =========================================================================
  const oliveMat = makeMilitaryMat(isPlayer ? 0x647755 : 0xa34537, {
    roughness: 0.74,
    metalness: 0.14,
    texSet: textures.armorMetal,
    normalScale: 0.58,
    envMapIntensity: 0.55,
  });
  const creamMat = makeMilitaryMat(isPlayer ? 0xe4dac0 : 0xd3c19b, {
    roughness: 0.76,
    metalness: 0.1,
    texSet: textures.armorMetal,
    normalScale: 0.48,
    envMapIntensity: 0.52,
  });
  const accentOrangeMat = makeMilitaryMat(isPlayer ? 0xd97828 : 0xdba02c, {
    roughness: 0.66,
    metalness: 0.15,
    texSet: textures.armorMetal,
    normalScale: 0.42,
    envMapIntensity: 0.58,
  });
  const darkOliveMat = makeMilitaryMat(isPlayer ? 0x455346 : 0x4b5150, {
    roughness: 0.78,
    metalness: 0.18,
    texSet: textures.armorMetal,
    normalScale: 0.54,
    envMapIntensity: 0.5,
  });
  const gunmetalMat = makeMilitaryMat(0x363b39, {
    roughness: 0.62,
    metalness: 0.5,
    texSet: textures.armorMetal,
    normalScale: 0.45,
    envMapIntensity: 0.68,
  });
  const visorRecessMat = makeMilitaryMat(0x161918, {
    roughness: 0.42,
    metalness: 0.2,
    envMapIntensity: 0.35,
  });
  const steelMat = makeMilitaryMat(0x8c928e, {
    roughness: 0.46,
    metalness: 0.66,
    envMapIntensity: 0.82,
  });
  const brassMat = makeMilitaryMat(0xb28f4a, {
    roughness: 0.48,
    metalness: 0.58,
    envMapIntensity: 0.76,
  });
  const rubberMat = makeMilitaryMat(0x262927, {
    roughness: 0.92,
    metalness: 0.04,
    texSet: textures.carbonWeave,
    normalScale: 0.55,
    envMapIntensity: 0.32,
  });
  const sootMat = makeMilitaryMat(0x1e201e, {
    roughness: 0.96,
    metalness: 0.08,
    envMapIntensity: 0.25,
  });

  // 温かく生き生きとした光学ガラスレンズ眼（ギラつかず愛嬌のある白熱アンバー／赤橙）
  const warmEyeHex = isPlayer ? 0xffcf4a : 0xf05c38;
  const eyeLensMat = makeMilitaryMat(warmEyeHex, {
    roughness: 0.2,
    metalness: 0.08,
    emissive: warmEyeHex,
    emissiveIntensity: 0.72,
    envMapIntensity: 0.85,
  });
  const catchLightMat = new THREE.MeshBasicMaterial({ color: 0xfffef4 });

  const bodyMaterials: THREE.MeshStandardMaterial[] = [
    oliveMat,
    creamMat,
    accentOrangeMat,
    darkOliveMat,
  ];
  const thermalMaterials: THREE.MeshStandardMaterial[] = [];
  const rotorMeshes: THREE.Object3D[] = [];
  const animatedLimbs: AnimatedLimbRef[] = [];
  const navStrobeMaterials: THREE.MeshBasicMaterial[] = [];

  const registerLimb = (obj: THREE.Object3D, kind: AnimatedLimbKind, phase = 0) => {
    animatedLimbs.push({
      obj,
      kind,
      phase,
      baseRotX: obj.rotation.x,
      baseRotY: obj.rotation.y,
      baseRotZ: obj.rotation.z,
    });
  };

  // 接地アンビエントオクルージョン影ディスク
  const shadowRadiusMap: Record<FrameId, number> = {
    stealth_comp: 1.56,
    cfrp_light: 1.72,
    insect_mantis: 1.78,
    beast_quad: 1.88,
    alli_std: 1.78,
    gyro_frame: 2.12,
    orbital_ti: 1.92,
    sic_heavy: 2.28,
  };
  const shadowRadius = shadowRadiusMap[loadout.frameId] ?? 1.8;
  const shadowGeo = new THREE.CircleGeometry(shadowRadius, 28);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x151715,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.03;
  shadowDisc.userData.noShadow = true;
  root.add(shadowDisc);

  // =========================================================================
  // 1. 鳥山明 × ミリタリー 愛嬌と精密メカを両立した全8形態ロボット造形
  // =========================================================================
  let mount: ChassisMountSpec;

  if (loadout.frameId === 'beast_quad') {
    // -----------------------------------------------------------------------
    // 🐺 獣型・四足駆逐（サンドランド／カプセルコーポ系 丸装甲ハウンド・ウォーカー）
    // -----------------------------------------------------------------------
    const hullPts = [
      new THREE.Vector2(0.01, -1.06),
      new THREE.Vector2(0.38, -0.9),
      new THREE.Vector2(0.52, -0.48),
      new THREE.Vector2(0.48, 0.02),
      new THREE.Vector2(0.58, 0.5),
      new THREE.Vector2(0.42, 0.86),
      new THREE.Vector2(0.01, 0.96),
    ];
    const bodyGeo = new THREE.LatheGeometry(hullPts, 28);
    bodyGeo.rotateZ(-Math.PI / 2);
    bodyGeo.scale(1.04, 0.86, 0.94);
    const bodyHull = new THREE.Mesh(bodyGeo, oliveMat);
    bodyHull.position.set(-0.04, 0.16, 0);

    const chestBand = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.055, 10, 26), creamMat);
    chestBand.rotation.y = Math.PI / 2;
    chestBand.position.set(0.38, 0.16, 0);

    const saddlePlate = new THREE.Mesh(makeChunkyBox(0.92, 0.18, 0.72, 0.08), creamMat);
    saddlePlate.position.set(0.04, 0.56, 0);
    const turretRing = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.22, 18), gunmetalMat);
    turretRing.position.set(0.06, 0.76, 0);
    bodyGroup.add(bodyHull, chestBand, saddlePlate, turretRing);

    for (const side of [-1, 1]) {
      const flankBox = new THREE.Mesh(makeChunkyBox(0.54, 0.28, 0.18, 0.06), creamMat);
      flankBox.position.set(-0.22, 0.2, side * 0.52);
      const stripe = new THREE.Mesh(makeChunkyBox(0.14, 0.3, 0.2, 0.03), accentOrangeMat);
      stripe.position.set(-0.18, 0.2, side * 0.52);
      bodyGroup.add(flankBox, stripe);
      addExhaustStack(bodyGroup, -0.78, 0.36, side * 0.38, 0.44, 0.055, steelMat, sootMat, 0.36);
    }

    // 愛嬌ある丸頭ハウンドヘッド（ジャバラ首＋明確に突出した双カメラ眼＋丸耳）
    const headGroup = new THREE.Group();
    headGroup.position.set(0.94, 0.4, 0);
    addBellowsJoint(headGroup, -0.1, -0.04, 0, 0.19, 3, 0.075, 'x', rubberMat);

    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.38, 24, 18), oliveMat);
    skull.scale.set(1.08, 0.94, 0.96);
    skull.position.set(0.2, 0.14, 0);

    const muzzle = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.26, 10, 16), creamMat);
    muzzle.rotation.z = Math.PI / 2;
    muzzle.position.set(0.56, 0.02, 0);
    const noseCap = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), gunmetalMat);
    noseCap.position.set(0.76, 0.04, 0);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.05, 10, 20), accentOrangeMat);
    collar.rotation.y = Math.PI / 2;
    collar.position.set(-0.02, 0.04, 0);
    headGroup.add(skull, muzzle, noseCap, collar);

    // 明確に額から突き出した双カメラ眼（球体とのめり込みゼロ！）
    addDualEyeVisorUnit(
      headGroup,
      0.54,
      0.22,
      0,
      0.46,
      0.2,
      0.072,
      gunmetalMat,
      visorRecessMat,
      brassMat,
      eyeLensMat,
      catchLightMat,
    );

    // ちょこんと立った丸型レーダー耳
    for (const side of [-1, 1]) {
      const earBase = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.1, 12), gunmetalMat);
      earBase.position.set(0.12, 0.44, side * 0.24);
      const earFin = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.22, 8, 12), creamMat);
      earFin.position.set(0.06, 0.6, side * 0.28);
      earFin.rotation.z = 0.34;
      earFin.rotation.x = side * 0.2;
      const earAccent = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), accentOrangeMat);
      earAccent.position.set(0.11, 0.56, side * 0.29);
      headGroup.add(earBase, earFin, earAccent);
    }
    bodyGroup.add(headGroup);

    // 4本の頑丈で愛嬌のある逆関節四足＋丸いゴムパッド足
    const legSpecs: [number, number, number][] = [
      [0.46, -0.06, -0.52],
      [0.46, -0.06, 0.52],
      [-0.58, -0.06, -0.52],
      [-0.58, -0.06, 0.52],
    ];
    legSpecs.forEach(([lx, ly, lz], idx) => {
      const side = lz < 0 ? -1 : 1;
      const isFront = idx < 2;
      const legPivot = new THREE.Group();
      legPivot.position.set(lx, ly, lz);

      addMilitaryDrumJoint(legPivot, 0, 0, -side * 0.04, 0.16, 0.22, 'z', gunmetalMat, brassMat);
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.135, 0.34, 10, 14), oliveMat);
      thigh.position.set(isFront ? 0.1 : -0.1, -0.26, side * 0.06);
      thigh.rotation.z = isFront ? 0.26 : -0.3;
      addBellowsJoint(legPivot, isFront ? 0.16 : -0.18, -0.5, side * 0.07, 0.105, 3, 0.055, 'y', rubberMat);
      const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.36, 10, 14), creamMat);
      shin.position.set(isFront ? 0.06 : -0.08, -0.78, side * 0.07);
      shin.rotation.z = isFront ? -0.2 : 0.24;
      addHydraulicPiston(
        legPivot,
        [isFront ? 0.02 : -0.02, -0.1, side * 0.16],
        [isFront ? 0.14 : -0.16, -0.52, side * 0.16],
        0.038,
        0.02,
        gunmetalMat,
        steelMat,
        brassMat,
      );
      const paw = new THREE.Mesh(makeChunkyBox(0.38, 0.16, 0.26, 0.07), gunmetalMat);
      paw.position.set(isFront ? 0.06 : 0.02, -1.04, side * 0.07);
      const pawPad = new THREE.Mesh(makeChunkyBox(0.32, 0.08, 0.22, 0.03), rubberMat);
      pawPad.position.set(isFront ? 0.06 : 0.02, -1.12, side * 0.07);
      legPivot.add(thigh, shin, paw, pawPad);

      bodyGroup.add(legPivot);
      registerLimb(legPivot, 'quadLeg', idx * Math.PI * 0.5);
    });

    // 元気に揺れる短い可動アンテナ尻尾
    const tailPivot = new THREE.Group();
    tailPivot.position.set(-1.02, 0.34, 0);
    const tailSeg = makeTubePipe(
      [
        [0, 0, 0],
        [-0.32, 0.18, 0],
        [-0.6, 0.38, 0],
      ],
      0.055,
      gunmetalMat,
    );
    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), accentOrangeMat);
    tailTip.position.set(-0.6, 0.38, 0);
    tailPivot.add(tailSeg, tailTip);
    bodyGroup.add(tailPivot);
    registerLimb(tailPivot, 'tail', 0);

    mount = {
      singleWeaponPos: [0.06, 0.98, 0],
      twinWeaponPos: [0.04, 0.92, 0],
      backpackPos: [-0.94, 0.24, 0],
      sensorPos: [0.44, 0.72, -0.36],
      batteryPos: [-0.42, -0.18, 0],
      coolingPos: [-0.72, 0.54, 0],
      navPos: [-0.14, 0.28, 0.68],
      baseHoverY: 1.56,
    };
  } else if (loadout.frameId === 'insect_mantis') {
    // -----------------------------------------------------------------------
    // 🦗 虫型・六脚甲殻（鳥山明風ぷっくり軍用ハチ・スカウトロボ）
    // -----------------------------------------------------------------------
    const thorax = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 18), oliveMat);
    thorax.scale.set(1.14, 0.88, 0.96);
    thorax.position.set(0.08, 0.16, 0);
    const chestCollar = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.05, 8, 22), creamMat);
    chestCollar.rotation.y = Math.PI / 2;
    chestCollar.position.set(0.32, 0.16, 0);
    bodyGroup.add(thorax, chestCollar);

    // ぷっくりした縞模様のカプセル腹部（クリーム×安全オレンジ帯）
    const abdomen = new THREE.Group();
    abdomen.position.set(-0.88, 0.1, 0);
    abdomen.rotation.z = -0.14;
    const abdHull = new THREE.Mesh(new THREE.SphereGeometry(0.48, 22, 16), creamMat);
    abdHull.scale.set(1.26, 0.86, 0.88);
    abdomen.add(abdHull);
    for (let s = 0; s < 3; s++) {
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.41 - s * 0.05, 0.048, 8, 22),
        s % 2 === 0 ? oliveMat : accentOrangeMat,
      );
      band.rotation.y = Math.PI / 2;
      band.position.x = 0.22 - s * 0.25;
      abdomen.add(band);
    }
    const stinger = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 12), gunmetalMat);
    stinger.rotation.z = Math.PI / 2;
    stinger.position.set(-0.68, -0.02, 0);
    abdomen.add(stinger);
    bodyGroup.add(abdomen);
    registerLimb(abdomen, 'tail', 0);

    // 大きな立体ゴーグル複眼の可愛い虫メカ頭部
    const head = new THREE.Group();
    head.position.set(0.76, 0.3, 0);
    const headPod = new THREE.Mesh(new THREE.SphereGeometry(0.36, 22, 16), oliveMat);
    headPod.scale.set(1.06, 0.92, 1.08);
    const chinGuard = new THREE.Mesh(makeChunkyBox(0.24, 0.16, 0.36, 0.06), creamMat);
    chinGuard.position.set(0.16, -0.22, 0);
    head.add(headPod, chinGuard);

    for (const side of [-1, 1]) {
      // 大きく愛嬌のある丸ゴーグルカメラ眼（頭部前面の外側にクリーン配置）
      addCameraEye(
        head,
        0.3,
        0.04,
        side * 0.21,
        0.135,
        gunmetalMat,
        eyeLensMat,
        catchLightMat,
        side * -0.24,
      );
      const antPivot = new THREE.Group();
      antPivot.position.set(0.12, 0.3, side * 0.14);
      const stalk = makeTubePipe(
        [
          [0, 0, 0],
          [0.14, 0.24, side * 0.12],
          [0.32, 0.38, side * 0.2],
        ],
        0.024,
        gunmetalMat,
      );
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), accentOrangeMat);
      ball.position.set(0.32, 0.38, side * 0.2);
      antPivot.add(stalk, ball);
      head.add(antPivot);
      registerLimb(antPivot, 'antenna', side > 0 ? 0 : Math.PI);
    }
    bodyGroup.add(head);

    // 6本すっきり畳まれた機械節足
    const legX = [0.34, 0.0, -0.34];
    legX.forEach((lx, row) => {
      for (const side of [-1, 1]) {
        const legPivot = new THREE.Group();
        legPivot.position.set(lx, -0.2, side * 0.42);
        const seg1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.28, 6, 10), gunmetalMat);
        seg1.position.set(0, -0.1, side * 0.16);
        seg1.rotation.x = side * 0.72;
        const knee = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), brassMat);
        knee.position.set(0, -0.2, side * 0.32);
        const seg2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.36, 6, 10), oliveMat);
        seg2.position.set(0, -0.48, side * 0.38);
        seg2.rotation.x = side * 0.12;
        const foot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), rubberMat);
        foot.position.set(0, -0.7, side * 0.4);
        legPivot.add(seg1, knee, seg2, foot);
        bodyGroup.add(legPivot);
        registerLimb(legPivot, 'insectLeg', row * 1.1 + (side > 0 ? 0 : Math.PI));
      }
    });

    // 4枚の丸み半透明アンバー翅（前縁フレーム付きで背景に溶けず視認性抜群！）
    const wingMat = makeMilitaryMat(0xe5c06a, {
      roughness: 0.36,
      metalness: 0.06,
      map: textures.insectWing,
      transparent: true,
      opacity: 0.74,
      side: THREE.DoubleSide,
      envMapIntensity: 0.42,
      depthWrite: false,
    });
    for (const side of [-1, 1]) {
      addMilitaryDrumJoint(bodyGroup, 0.08, 0.42, side * 0.32, 0.13, 0.16, 'z', gunmetalMat, accentOrangeMat);
      const wingConfigs: [number, number, number, number][] = [
        [0.14, 1.38, 0.56, 0.22],
        [-0.2, 1.08, 0.44, -0.16],
      ];
      wingConfigs.forEach(([wx, span, chord, sweep], wi) => {
        const wPivot = new THREE.Group();
        wPivot.position.set(wx, 0.48, side * 0.26);
        const wingBlade = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), wingMat);
        wingBlade.rotation.x = -Math.PI / 2;
        wingBlade.scale.set(chord, span, 1);
        wingBlade.position.set(-0.22 + sweep * 0.4, 0.06, side * span * 0.48);
        wingBlade.rotation.z = side * (0.28 + sweep);
        wingBlade.userData.noShadow = true;
        const spar = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, span * 0.82, 6, 8), gunmetalMat);
        spar.rotation.x = Math.PI / 2;
        spar.position.set(-0.08 + sweep * 0.3, 0.07, side * span * 0.44);
        spar.rotation.y = side * -(0.22 + sweep * 0.6);
        wPivot.add(wingBlade, spar);
        bodyGroup.add(wPivot);
        registerLimb(wPivot, side < 0 ? 'insectWingL' : 'insectWingR', wi * 0.9);
      });
    }

    // 腹部武装接続パイロン
    const insectPylon = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.24, 10), gunmetalMat);
    insectPylon.position.set(0.32, -0.16, 0);
    bodyGroup.add(insectPylon);

    mount = {
      singleWeaponPos: [0.24, -0.26, 0],
      twinWeaponPos: [0.22, 0.04, 0],
      backpackPos: [-0.46, 0.44, 0],
      sensorPos: [0.28, 0.64, 0],
      batteryPos: [-0.22, -0.24, 0],
      coolingPos: [-0.52, 0.66, 0],
      navPos: [0.06, 0.2, 0.6],
      baseHoverY: 1.56,
    };
  } else if (loadout.frameId === 'cfrp_light') {
    // -----------------------------------------------------------------------
    // 🦅 鳥型・高速ラプター（鳥山明／ジブリ風 ぷっくりヴィンテージ軍用偵察鳥メカ）
    // -----------------------------------------------------------------------
    const bodyPts = [
      new THREE.Vector2(0.01, -0.96),
      new THREE.Vector2(0.32, -0.78),
      new THREE.Vector2(0.5, -0.26),
      new THREE.Vector2(0.54, 0.24),
      new THREE.Vector2(0.42, 0.72),
      new THREE.Vector2(0.01, 0.9),
    ];
    const fuseGeo = new THREE.LatheGeometry(bodyPts, 28);
    fuseGeo.rotateZ(-Math.PI / 2);
    fuseGeo.scale(1.06, 0.88, 0.94);
    const fuselage = new THREE.Mesh(fuseGeo, oliveMat);
    fuselage.position.set(-0.02, 0.14, 0);

    const bellyFairing = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.72, 10, 16), creamMat);
    bellyFairing.rotation.z = Math.PI / 2;
    bellyFairing.position.set(0.04, -0.1, 0);
    bodyGroup.add(fuselage, bellyFairing);

    // 可愛いフクロウ風コックピットヘッド＋丸い軍用嘴ノーズコーン
    const birdHead = new THREE.Group();
    birdHead.position.set(0.76, 0.36, 0);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.36, 24, 18), creamMat);
    const helmetCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.375, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.48),
      oliveMat,
    );
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.34, 14), accentOrangeMat);
    beak.rotation.z = -Math.PI / 2;
    beak.position.set(0.46, -0.06, 0);
    birdHead.add(skull, helmetCap, beak);

    addDualEyeVisorUnit(
      birdHead,
      0.32,
      0.08,
      0,
      0.44,
      0.2,
      0.072,
      gunmetalMat,
      visorRecessMat,
      brassMat,
      eyeLensMat,
      catchLightMat,
    );
    bodyGroup.add(birdHead);

    // レトロ軍用機の丸み翼＋ペイント・ラウンデル国籍マーク
    for (const side of [-1, 1]) {
      const wingPivot = new THREE.Group();
      wingPivot.position.set(0.08, 0.22, side * 0.44);
      addMilitaryDrumJoint(wingPivot, 0, 0, 0, 0.16, 0.2, 'x', gunmetalMat, brassMat);

      const innerWing = new THREE.Mesh(makeChunkyBox(0.78, 0.14, 1.06, 0.065), oliveMat);
      innerWing.position.set(-0.08, 0.04, side * 0.58);
      innerWing.rotation.y = side * -0.16;

      const tipWing = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.52, 8, 14), creamMat);
      tipWing.rotation.x = Math.PI / 2;
      tipWing.scale.set(1.18, 1.0, 0.32);
      tipWing.position.set(-0.24, 0.08, side * 1.38);

      const roundel = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.02, 18), creamMat);
      roundel.position.set(-0.1, 0.12, side * 0.72);
      const roundelDot = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.026, 14), accentOrangeMat);
      roundelDot.position.set(-0.1, 0.124, side * 0.72);

      wingPivot.add(innerWing, tipWing, roundel, roundelDot);
      bodyGroup.add(wingPivot);
      registerLimb(wingPivot, side < 0 ? 'avianWingL' : 'avianWingR', 0);

      // すっきり収納された着陸タロンポッド
      const skidStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.3, 10), gunmetalMat);
      skidStrut.position.set(-0.04, -0.44, side * 0.3);
      const footPod = new THREE.Mesh(makeChunkyBox(0.34, 0.14, 0.2, 0.06), gunmetalMat);
      footPod.position.set(0.04, -0.58, side * 0.3);
      bodyGroup.add(skidStrut, footPod);
    }

    // 愛嬌のある扇形V字尾翼
    const tailPivot = new THREE.Group();
    tailPivot.position.set(-0.82, 0.22, 0);
    for (const side of [-1, 1]) {
      const fin = new THREE.Mesh(makeChunkyBox(0.56, 0.09, 0.34, 0.04), oliveMat);
      fin.position.set(-0.26, 0.14, side * 0.26);
      fin.rotation.x = side * 0.42;
      fin.rotation.y = side * -0.22;
      tailPivot.add(fin);
    }
    bodyGroup.add(tailPivot);
    registerLimb(tailPivot, 'tail', 0);

    // 胴体下武装パイロン
    const birdPylon = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.24, 10), gunmetalMat);
    birdPylon.position.set(0.32, -0.24, 0);
    bodyGroup.add(birdPylon);

    mount = {
      singleWeaponPos: [0.26, -0.34, 0],
      twinWeaponPos: [0.16, -0.02, 0],
      backpackPos: [-0.66, 0.24, 0],
      sensorPos: [0.32, 0.66, 0],
      batteryPos: [-0.24, -0.22, 0],
      coolingPos: [-0.52, 0.46, 0],
      navPos: [0.04, 0.18, 1.56],
      baseHoverY: 1.66,
    };
  } else if (loadout.frameId === 'sic_heavy') {
    // -----------------------------------------------------------------------
    // 🪲 甲虫型・重装カブト要塞（サンドランド戦車 × 鍛造カブト角 重装甲4脚！）
    // -----------------------------------------------------------------------
    const carapace = new THREE.Mesh(
      new THREE.SphereGeometry(1.04, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.55),
      oliveMat,
    );
    carapace.scale.set(1.16, 0.8, 1.02);
    carapace.position.set(-0.06, 0.14, 0);

    const lowerHull = new THREE.Mesh(makeChunkyBox(1.94, 0.56, 1.72, 0.2), creamMat);
    lowerHull.position.set(-0.06, -0.04, 0);

    const armorBelt = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.06, 10, 28), gunmetalMat);
    armorBelt.rotation.x = Math.PI / 2;
    armorBelt.scale.set(1.15, 1.01, 1);
    armorBelt.position.set(-0.06, 0.12, 0);
    bodyGroup.add(carapace, lowerHull, armorBelt);

    addRoundHatch(bodyGroup, -0.22, 0.94, 0, 0.34, 'y', creamMat, gunmetalMat);
    addWhipAntenna(bodyGroup, -0.62, 0.82, -0.34, 0.68, gunmetalMat, accentOrangeMat);

    // 前面装甲キャブバイザー（甲殻の前面からしっかり突き出して視認性抜群！）
    addDualEyeVisorUnit(
      bodyGroup,
      1.08,
      0.24,
      0,
      0.66,
      0.24,
      0.088,
      gunmetalMat,
      visorRecessMat,
      brassMat,
      eyeLensMat,
      catchLightMat,
    );

    // 堂々と湾曲する鍛造スチール製カブトムシ頭角
    const hornGroup = new THREE.Group();
    hornGroup.position.set(0.74, 0.52, 0);
    const hornCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 0.2, 14), brassMat);
    hornCollar.rotation.z = -0.68;
    const hornShaft = makeTubePipe(
      [
        [0, 0, 0],
        [0.44, 0.14, 0],
        [0.86, 0.48, 0],
      ],
      0.12,
      steelMat,
    );
    const prongL = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.28, 8, 10), accentOrangeMat);
    prongL.position.set(0.96, 0.6, -0.16);
    prongL.rotation.set(-0.45, 0, -0.6);
    const prongR = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.28, 8, 10), accentOrangeMat);
    prongR.position.set(0.96, 0.6, 0.16);
    prongR.rotation.set(0.45, 0, -0.6);
    hornGroup.add(hornCollar, hornShaft, prongL, prongR);
    bodyGroup.add(hornGroup);

    // 側面ボルトリベット＆後部丸型燃料タンク＆排気煙突
    for (const side of [-1, 1]) {
      const bumper = new THREE.Mesh(makeChunkyBox(0.76, 0.28, 0.22, 0.08), darkOliveMat);
      bumper.position.set(0.12, 0.16, side * 0.98);
      const drum = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.42, 10, 14), creamMat);
      drum.position.set(-1.04, 0.36, side * 0.48);
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.036, 8, 16), accentOrangeMat);
      strap.rotation.x = Math.PI / 2;
      strap.position.set(-1.04, 0.36, side * 0.48);
      bodyGroup.add(bumper, drum, strap);
      addExhaustStack(bodyGroup, -0.92, 0.56, side * 0.66, 0.46, 0.06, steelMat, sootMat, 0.28);
    }

    // 4本のどっしり重油圧キャタピラ風ブーツ脚
    const heavyLegs: [number, number, number][] = [
      [0.54, -0.16, -0.8],
      [0.54, -0.16, 0.8],
      [-0.64, -0.16, -0.8],
      [-0.64, -0.16, 0.8],
    ];
    heavyLegs.forEach(([lx, ly, lz], idx) => {
      const side = lz < 0 ? -1 : 1;
      const legPivot = new THREE.Group();
      legPivot.position.set(lx, ly, lz);
      addMilitaryDrumJoint(legPivot, 0, 0, -side * 0.06, 0.23, 0.26, 'z', gunmetalMat, brassMat);
      addBellowsJoint(legPivot, 0, -0.24, side * 0.15, 0.16, 3, 0.075, 'y', rubberMat);
      const shin = new THREE.Mesh(makeChunkyBox(0.4, 0.42, 0.34, 0.09), oliveMat);
      shin.position.set(0, -0.5, side * 0.18);
      addHydraulicPiston(
        legPivot,
        [0.16, -0.05, side * 0.06],
        [0.18, -0.84, side * 0.26],
        0.06,
        0.032,
        gunmetalMat,
        steelMat,
        brassMat,
      );
      const foot = new THREE.Mesh(makeChunkyBox(0.64, 0.24, 0.46, 0.1), gunmetalMat);
      foot.position.set(0.04, -0.86, side * 0.22);
      const pad = new THREE.Mesh(makeChunkyBox(0.56, 0.09, 0.4, 0.03), rubberMat);
      pad.position.set(0.04, -0.98, side * 0.22);
      legPivot.add(shin, foot, pad);
      bodyGroup.add(legPivot);
      registerLimb(legPivot, 'heavyLeg', idx * Math.PI * 0.5);
    });

    // 右肩の重砲塔ペデスタル
    const weaponPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.24, 16), gunmetalMat);
    weaponPedestal.position.set(0.32, 0.8, 0.48);
    bodyGroup.add(weaponPedestal);

    mount = {
      singleWeaponPos: [0.34, 0.94, 0.48],
      twinWeaponPos: [0.2, 0.92, 0],
      backpackPos: [-1.14, 0.36, 0],
      sensorPos: [-0.08, 1.04, -0.44],
      batteryPos: [-0.74, -0.24, 0],
      coolingPos: [-0.94, 0.66, 0],
      navPos: [0.06, 0.28, 1.18],
      baseHoverY: 1.54,
    };
  } else if (loadout.frameId === 'stealth_comp') {
    // -----------------------------------------------------------------------
    // 🦇 蝠翼型・ステルス奇襲（コンパクト丸胴＋大きなレーダー耳＋可愛い隠密コウモリメカ）
    // -----------------------------------------------------------------------
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.52, 24, 18), darkOliveMat);
    torso.scale.set(1.12, 0.86, 0.92);
    torso.position.set(0.04, 0.14, 0);
    const bellyStrip = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.52, 8, 14), creamMat);
    bellyStrip.rotation.z = Math.PI / 2;
    bellyStrip.position.set(0.04, -0.1, 0);
    bodyGroup.add(torso, bellyStrip);

    // クリーンな前面カメラバイザー（めり込みゼロ）
    addDualEyeVisorUnit(
      bodyGroup,
      0.58,
      0.18,
      0,
      0.46,
      0.2,
      0.072,
      gunmetalMat,
      visorRecessMat,
      brassMat,
      eyeLensMat,
      catchLightMat,
    );

    // 愛嬌満点の大きなお椀型コウモリレーダー耳（外ダークオリーブ・内真鍮オレンジ皿）
    for (const side of [-1, 1]) {
      const earPivot = new THREE.Group();
      earPivot.position.set(0.22, 0.5, side * 0.26);
      const earOuter = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.52, 16), darkOliveMat);
      earOuter.position.set(0, 0.2, 0);
      earOuter.rotation.x = side * 0.2;
      earOuter.rotation.z = -0.12;
      const earInner = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.36, 12), accentOrangeMat);
      earInner.position.set(0.06, 0.18, side * 0.02);
      earInner.rotation.x = side * 0.2;
      earInner.rotation.z = -0.12;
      earPivot.add(earOuter, earInner);
      bodyGroup.add(earPivot);
      registerLimb(earPivot, 'antenna', side > 0 ? 0 : 1.2);
    }

    // スカロップ付きマット軍用コウモリ翼
    for (const side of [-1, 1]) {
      const wingPivot = new THREE.Group();
      wingPivot.position.set(0.02, 0.18, side * 0.44);
      addMilitaryDrumJoint(wingPivot, 0, 0, 0, 0.15, 0.18, 'x', gunmetalMat, accentOrangeMat);

      const spar = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 1.24, 8, 12), gunmetalMat);
      spar.rotation.x = Math.PI / 2;
      spar.position.set(-0.06, 0.08, side * 0.7);
      spar.rotation.y = side * -0.18;

      const membrane = new THREE.Mesh(makeChunkyBox(0.84, 0.065, 1.28, 0.03), darkOliveMat);
      membrane.position.set(-0.26, 0.02, side * 0.82);
      membrane.rotation.y = side * -0.2;

      const tipCap = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), accentOrangeMat);
      tipCap.position.set(-0.16, 0.08, side * 1.4);
      wingPivot.add(spar, membrane, tipCap);
      bodyGroup.add(wingPivot);
      registerLimb(wingPivot, side < 0 ? 'batWingL' : 'batWingR', 0);

      const skid = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.24, 8, 10), gunmetalMat);
      skid.rotation.z = Math.PI / 2;
      skid.position.set(-0.04, -0.44, side * 0.24);
      bodyGroup.add(skid);
    }

    const batPylon = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.22, 10), gunmetalMat);
    batPylon.position.set(0.3, -0.18, 0);
    bodyGroup.add(batPylon);

    mount = {
      singleWeaponPos: [0.24, -0.28, 0],
      twinWeaponPos: [0.14, -0.08, 0],
      backpackPos: [-0.66, 0.18, 0],
      sensorPos: [-0.06, 0.62, 0],
      batteryPos: [-0.24, -0.2, 0],
      coolingPos: [-0.54, 0.36, 0],
      navPos: [-0.14, 0.18, 1.56],
      baseHoverY: 1.56,
    };
  } else if (loadout.frameId === 'gyro_frame') {
    // -----------------------------------------------------------------------
    // 🕷 蜘蛛型・多脚ジャイロ砲台（タチコマ × 鳥山明 3眼丸ドーム多脚戦車！）
    // -----------------------------------------------------------------------
    const turretDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.76, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.56),
      creamMat,
    );
    turretDome.position.set(0, 0.36, 0);

    const turretHull = new THREE.Mesh(
      new THREE.SphereGeometry(0.76, 28, 16, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48),
      oliveMat,
    );
    turretHull.position.set(0, 0.36, 0);

    const midRing = new THREE.Mesh(new THREE.TorusGeometry(0.77, 0.045, 10, 28), gunmetalMat);
    midRing.rotation.x = Math.PI / 2;
    midRing.position.set(0, 0.3, 0);

    // 上部丸ハッチ＋ウィップ無線アンテナ
    addRoundHatch(bodyGroup, -0.06, 1.08, 0, 0.3, 'y', oliveMat, gunmetalMat);
    addWhipAntenna(bodyGroup, -0.32, 1.02, -0.24, 0.66, gunmetalMat, accentOrangeMat);

    // 愛嬌抜群のタチコマ風3眼立体カメラポッド（前面ドームの外側にクリーン配置！）
    const eyeSpecs: [number, number, number, number, number][] = [
      [0.72, 0.48, -0.28, 0.125, 0.32],
      [0.72, 0.48, 0.28, 0.125, -0.32],
      [0.77, 0.36, 0.0, 0.14, 0.0],
    ];
    for (const [ex, ey, ez, er, ry] of eyeSpecs) {
      addCameraEye(bodyGroup, ex, ey, ez, er, gunmetalMat, eyeLensMat, catchLightMat, ry);
    }

    // 背面丸ポッド＋下部回転ジャイロリング
    const rearPod = new THREE.Mesh(new THREE.SphereGeometry(0.46, 22, 16), oliveMat);
    rearPod.scale.set(1.12, 0.88, 0.92);
    rearPod.position.set(-0.84, 0.36, 0);
    const gyroRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.055, 10, 26), brassMat);
    gyroRing.rotation.x = Math.PI / 2;
    gyroRing.position.set(0, -0.22, 0);
    rotorMeshes.push(gyroRing);
    bodyGroup.add(turretDome, turretHull, midRing, rearPod, gyroRing);

    // 右舷武装マウントジンバル
    const sideMount = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.24, 14), gunmetalMat);
    sideMount.rotation.x = Math.PI / 2;
    sideMount.position.set(0.2, 0.42, 0.78);
    const sideRing = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.036, 8, 16), accentOrangeMat);
    sideRing.position.set(0.2, 0.42, 0.88);
    bodyGroup.add(sideMount, sideRing);

    // 6本の頑丈で可愛い丸関節クモ脚＋丸ゴム足
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const legRoot = new THREE.Group();
      legRoot.position.set(Math.cos(ang) * 0.56, -0.18, Math.sin(ang) * 0.56);
      legRoot.rotation.y = -ang;

      const hip = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), gunmetalMat);
      const femur = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.5, 8, 12), creamMat);
      femur.position.set(0.32, 0.06, 0);
      femur.rotation.z = 1.24;
      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), accentOrangeMat);
      knee.position.set(0.62, 0.16, 0);
      const tibia = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.84, 8, 12), oliveMat);
      tibia.position.set(0.82, -0.32, 0);
      tibia.rotation.z = 0.24;
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), rubberMat);
      foot.position.set(0.94, -0.82, 0);
      legRoot.add(hip, femur, knee, tibia, foot);

      bodyGroup.add(legRoot);
      registerLimb(legRoot, 'spiderLeg', i * (Math.PI / 3));
    }

    mount = {
      singleWeaponPos: [0.3, 0.42, 0.9],
      twinWeaponPos: [0.16, 0.94, 0],
      backpackPos: [-1.14, 0.36, 0],
      sensorPos: [0.06, 1.06, 0.44],
      batteryPos: [-0.82, -0.06, 0],
      coolingPos: [-0.94, 0.66, 0],
      navPos: [0.0, 0.42, 1.02],
      baseHoverY: 1.62,
    };
  } else if (loadout.frameId === 'orbital_ti') {
    // -----------------------------------------------------------------------
    // 🪽 機神型・軌道チタン人型（レトロ宇宙服ヒーロー × 4基ロケット翼ポッド！）
    // -----------------------------------------------------------------------
    // 骨盤＋ジャバラ腰
    const pelvis = new THREE.Mesh(makeChunkyBox(0.64, 0.28, 0.72, 0.11), oliveMat);
    pelvis.position.set(0, -0.18, 0);
    addBellowsJoint(bodyGroup, 0, 0.04, 0, 0.26, 3, 0.07, 'y', rubberMat);

    // 宇宙服風丸み胸胴体（クリーム主体＋オリーブ肩ヨーク＋オレンジ任務パッチ）
    const chestPts = [
      new THREE.Vector2(0.32, -0.32),
      new THREE.Vector2(0.54, -0.06),
      new THREE.Vector2(0.56, 0.24),
      new THREE.Vector2(0.4, 0.44),
      new THREE.Vector2(0.28, 0.48),
    ];
    const chestGeo = new THREE.LatheGeometry(chestPts, 28);
    chestGeo.scale(0.94, 1.0, 1.06);
    const chest = new THREE.Mesh(chestGeo, creamMat);
    chest.position.set(0, 0.46, 0);

    const chestPlate = new THREE.Mesh(makeChunkyBox(0.22, 0.42, 0.56, 0.08), oliveMat);
    chestPlate.position.set(0.44, 0.5, 0);
    const chestStripe = new THREE.Mesh(makeChunkyBox(0.24, 0.08, 0.42, 0.025), accentOrangeMat);
    chestStripe.position.set(0.45, 0.62, 0);
    const neckCollar = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.065, 10, 24), brassMat);
    neckCollar.rotation.x = Math.PI / 2;
    neckCollar.position.set(0.03, 0.94, 0);
    bodyGroup.add(pelvis, chest, chestPlate, chestStripe, neckCollar);

    // レトロ宇宙ヘルメット頭部＋クリーンな双光学カメラバイザー
    const head = new THREE.Group();
    head.position.set(0.04, 1.24, 0);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.36, 26, 20), creamMat);
    helmet.scale.set(1.04, 0.96, 1.04);
    const crownBand = new THREE.Mesh(makeChunkyBox(0.58, 0.08, 0.14, 0.03), accentOrangeMat);
    crownBand.position.set(-0.02, 0.34, 0);
    head.add(helmet, crownBand);

    addDualEyeVisorUnit(
      head,
      0.34,
      0.02,
      0,
      0.46,
      0.22,
      0.075,
      gunmetalMat,
      visorRecessMat,
      brassMat,
      eyeLensMat,
      catchLightMat,
    );
    for (const side of [-1, 1]) {
      const earPod = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.09, 14), oliveMat);
      earPod.rotation.x = Math.PI / 2;
      earPod.position.set(0, 0.02, side * 0.37);
      const earCap = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), accentOrangeMat);
      earCap.position.set(0, 0.02, side * 0.42);
      head.add(earPod, earCap);
    }
    addWhipAntenna(head, -0.14, 0.3, -0.2, 0.46, gunmetalMat, accentOrangeMat);
    bodyGroup.add(head);

    // 肘の曲がった自然な宇宙腕（右前腕が武装クレードルへ直結！）
    for (const side of [-1, 1]) {
      const armPivot = new THREE.Group();
      armPivot.position.set(0.04, 0.68, side * 0.66);

      const pauldron = new THREE.Mesh(
        new THREE.SphereGeometry(0.26, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.64),
        oliveMat,
      );
      pauldron.rotation.x = side * 0.4;
      pauldron.position.set(0, 0.06, side * 0.02);
      const pBand = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.032, 8, 18), accentOrangeMat);
      pBand.rotation.x = Math.PI / 2 + side * 0.4;
      pBand.position.set(0, 0.0, side * 0.04);

      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.28, 8, 12), creamMat);
      upper.position.set(0.06, -0.24, side * 0.06);
      upper.rotation.z = 0.22;
      addMilitaryDrumJoint(armPivot, 0.12, -0.44, side * 0.06, 0.11, 0.16, 'z', gunmetalMat, brassMat);

      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.28, 8, 12), oliveMat);
      forearm.rotation.z = Math.PI / 2;
      forearm.position.set(0.32, -0.44, side * 0.06);

      armPivot.add(pauldron, pBand, upper, forearm);
      if (side < 0) {
        const fist = new THREE.Mesh(makeChunkyBox(0.18, 0.18, 0.18, 0.05), gunmetalMat);
        fist.position.set(0.5, -0.44, side * 0.06);
        const buckler = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.08, 22), creamMat);
        buckler.rotation.x = Math.PI / 2;
        buckler.position.set(0.34, -0.44, side * 0.2);
        const bRim = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.03, 8, 22), oliveMat);
        bRim.position.set(0.34, -0.44, side * 0.21);
        const bCenter = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), accentOrangeMat);
        bCenter.scale.set(1, 1, 0.45);
        bCenter.position.set(0.34, -0.44, side * 0.25);
        armPivot.add(fist, buckler, bRim, bCenter);
      }
      bodyGroup.add(armPivot);
      registerLimb(armPivot, side < 0 ? 'armL' : 'armR', 0);
    }

    // 4基のレトロ・ロケット翼ポッド（クリーム弾頭×オリーブ胴×オレンジ帯）
    const binderConfigs: [AnimatedLimbKind, number, number, number][] = [
      ['binderUL', 0.82, -0.56, 0.42],
      ['binderUR', 0.82, 0.56, 0.42],
      ['binderLL', 0.12, -0.52, -0.32],
      ['binderLR', 0.12, 0.52, -0.32],
    ];
    for (const [kind, by, bz, tiltX] of binderConfigs) {
      const side = bz < 0 ? -1 : 1;
      const bPivot = new THREE.Group();
      bPivot.position.set(-0.5, by, bz);
      const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.78, 10, 14), creamMat);
      pod.rotation.z = Math.PI / 2;
      pod.position.set(-0.44, 0.04, side * 0.24);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.036, 8, 16), accentOrangeMat);
      band.rotation.y = Math.PI / 2;
      band.position.set(-0.2, 0.04, side * 0.24);
      const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.22, 14), oliveMat);
      tail.rotation.z = Math.PI / 2;
      tail.position.set(-0.84, 0.04, side * 0.24);
      bPivot.rotation.set(side * tiltX, side * -0.24, 0);
      bPivot.add(pod, band, tail);
      bodyGroup.add(bPivot);
      registerLimb(bPivot, kind, 0);
    }

    // どっしり頑丈なレトロ宇宙ブーツ二足（鳥山明風の太短シルエット！）
    for (const side of [-1, 1]) {
      const legPivot = new THREE.Group();
      legPivot.position.set(0.0, -0.24, side * 0.37);
      addMilitaryDrumJoint(legPivot, 0, 0, 0, 0.145, 0.2, 'z', gunmetalMat, brassMat);
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.165, 0.22, 8, 14), creamMat);
      thigh.position.set(0.03, -0.22, 0);
      thigh.rotation.z = 0.14;
      addBellowsJoint(legPivot, 0.05, -0.44, 0, 0.145, 3, 0.055, 'y', rubberMat);
      const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.175, 0.28, 8, 14), oliveMat);
      shin.position.set(0.0, -0.72, 0);
      shin.rotation.z = -0.14;
      const boot = new THREE.Mesh(makeChunkyBox(0.6, 0.26, 0.4, 0.11), creamMat);
      boot.position.set(0.1, -0.98, 0);
      const toeCap = new THREE.Mesh(makeChunkyBox(0.22, 0.22, 0.36, 0.09), accentOrangeMat);
      toeCap.position.set(0.34, -0.98, 0);
      const sole = new THREE.Mesh(makeChunkyBox(0.56, 0.08, 0.36, 0.03), rubberMat);
      sole.position.set(0.1, -1.11, 0);
      legPivot.add(thigh, shin, boot, toeCap, sole);
      bodyGroup.add(legPivot);
      registerLimb(legPivot, side < 0 ? 'legL' : 'legR', 0);
    }

    mount = {
      singleWeaponPos: [0.4, 0.24, 0.74],
      twinWeaponPos: [0.12, 0.94, 0],
      backpackPos: [-0.58, 0.54, 0],
      sensorPos: [0.04, 1.06, -0.56],
      batteryPos: [-0.36, 0.1, 0],
      coolingPos: [-0.74, 0.74, 0],
      navPos: [-0.26, 0.54, 0.98],
      baseHoverY: 1.54,
    };
  } else {
    // -----------------------------------------------------------------------
    // 🤖 人型・汎用二足フレーム（alli_std — 初期主人公機！）
    // クロノトリガー「ロボ」× サンドランド「ジャンプメカ」× Ma.K 系：
    // どっしり丸みのあるボイラー胸部＋可愛いドーム頭部＆立体3D双カメラ眼＋
    // 肘の曲がった自然な両腕（右腕武装直結／左腕丸リベット盾）＋安定感のある二足ブーツ！
    // -----------------------------------------------------------------------
    // 骨盤＋ジャバラ腰
    const pelvis = new THREE.Mesh(makeChunkyBox(0.62, 0.28, 0.72, 0.11), darkOliveMat);
    pelvis.position.set(0, -0.18, 0);
    addBellowsJoint(bodyGroup, 0, 0.04, 0, 0.26, 3, 0.07, 'y', rubberMat);

    // ぷっくり力強い丸みボイラー型胸部装甲（オリーブセージ）
    const chestPts = [
      new THREE.Vector2(0.32, -0.34),
      new THREE.Vector2(0.56, -0.06),
      new THREE.Vector2(0.58, 0.24),
      new THREE.Vector2(0.42, 0.44),
      new THREE.Vector2(0.28, 0.48),
    ];
    const chestGeo = new THREE.LatheGeometry(chestPts, 28);
    chestGeo.scale(0.96, 1.0, 1.06);
    const chest = new THREE.Mesh(chestGeo, oliveMat);
    chest.position.set(0, 0.48, 0);

    // 前面コックピット装甲ハッチ（サンドクリーム＋安全オレンジ識別帯＋軍用放熱スリット2本）
    const chestHatch = new THREE.Mesh(makeChunkyBox(0.22, 0.46, 0.62, 0.09), creamMat);
    chestHatch.position.set(0.46, 0.5, 0);
    const chestStripe = new THREE.Mesh(makeChunkyBox(0.24, 0.08, 0.48, 0.025), accentOrangeMat);
    chestStripe.position.set(0.47, 0.64, 0);
    const ventTop = new THREE.Mesh(makeChunkyBox(0.04, 0.042, 0.34, 0.015), gunmetalMat);
    ventTop.position.set(0.575, 0.49, 0);
    const ventBot = new THREE.Mesh(makeChunkyBox(0.04, 0.042, 0.34, 0.015), gunmetalMat);
    ventBot.position.set(0.575, 0.41, 0);
    addRivetRing(bodyGroup, 0.57, 0.5, 0, 0.22, 4, 0.02, 'x', brassMat);

    // 襟の鋳鉄ガードリング
    const neckCollar = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.065, 10, 24), gunmetalMat);
    neckCollar.rotation.x = Math.PI / 2;
    neckCollar.position.set(0.03, 0.96, 0);
    bodyGroup.add(pelvis, chest, chestHatch, chestStripe, ventTop, ventBot, neckCollar);

    // 愛嬌と無骨さが同居する丸ドーム頭部（独立ヘッド＋立体3D双カメラ眼）
    const head = new THREE.Group();
    head.position.set(0.05, 1.22, 0);
    const headDome = new THREE.Mesh(new THREE.SphereGeometry(0.34, 26, 20), oliveMat);
    headDome.scale.set(1.06, 0.92, 1.04);
    const headTopCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.352, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.36),
      creamMat,
    );
    headTopCap.scale.set(1.06, 0.92, 1.04);
    head.add(headDome, headTopCap);

    // 明確に額から突き出した凹型バイザー＆双光学カメラ眼（めり込み・Zファイティングゼロ！）
    addDualEyeVisorUnit(
      head,
      0.34,
      0.01,
      0,
      0.46,
      0.21,
      0.075,
      gunmetalMat,
      visorRecessMat,
      brassMat,
      eyeLensMat,
      catchLightMat,
    );

    // 両耳の小型通信ドラム＋左後頭部のウィップ無線アンテナ
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.09, 14), gunmetalMat);
      ear.rotation.x = Math.PI / 2;
      ear.position.set(0, 0.02, side * 0.35);
      const earCap = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), accentOrangeMat);
      earCap.position.set(0, 0.02, side * 0.4);
      head.add(ear, earCap);
    }
    addWhipAntenna(head, -0.14, 0.28, -0.18, 0.5, gunmetalMat, accentOrangeMat);
    bodyGroup.add(head);

    // 広めの丸ドーム肩装甲＋肘を曲げた自然な両腕（右腕前腕が武装クレードルへ直結！）
    for (const side of [-1, 1]) {
      const armPivot = new THREE.Group();
      armPivot.position.set(0.04, 0.68, side * 0.68);

      const pauldron = new THREE.Mesh(
        new THREE.SphereGeometry(0.27, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.64),
        oliveMat,
      );
      pauldron.rotation.x = side * 0.42;
      pauldron.position.set(0, 0.06, side * 0.02);
      const pStripe = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.032, 8, 20), accentOrangeMat);
      pStripe.rotation.x = Math.PI / 2 + side * 0.42;
      pStripe.position.set(0, 0.0, side * 0.04);

      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.28, 8, 12), creamMat);
      upper.position.set(0.06, -0.24, side * 0.06);
      upper.rotation.z = 0.22;
      addMilitaryDrumJoint(armPivot, 0.12, -0.46, side * 0.06, 0.115, 0.16, 'z', gunmetalMat, brassMat);

      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.28, 8, 12), oliveMat);
      forearm.rotation.z = Math.PI / 2;
      forearm.position.set(0.32, -0.46, side * 0.06);
      const wristRing = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.028, 8, 16), gunmetalMat);
      wristRing.rotation.y = Math.PI / 2;
      wristRing.position.set(0.46, -0.46, side * 0.06);

      armPivot.add(pauldron, pStripe, upper, forearm, wristRing);

      if (side < 0) {
        // 左手：丸い握りマニピュレータ＋クラシックな軍用丸リベット盾
        const hand = new THREE.Mesh(makeChunkyBox(0.18, 0.18, 0.18, 0.05), gunmetalMat);
        hand.position.set(0.52, -0.46, side * 0.06);
        const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.09, 24), oliveMat);
        shield.rotation.x = Math.PI / 2;
        shield.position.set(0.34, -0.46, side * 0.22);
        const shieldRim = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.034, 8, 24), creamMat);
        shieldRim.position.set(0.34, -0.46, side * 0.23);
        const shieldBoss = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), accentOrangeMat);
        shieldBoss.scale.set(1, 1, 0.48);
        shieldBoss.position.set(0.34, -0.46, side * 0.27);
        addRivetRing(armPivot, 0.34, -0.46, side * 0.265, 0.26, 6, 0.02, 'z', brassMat);
        armPivot.add(hand, shield, shieldRim, shieldBoss);
      }

      bodyGroup.add(armPivot);
      registerLimb(armPivot, side < 0 ? 'armL' : 'armR', 0);
    }

    // どっしり安定感のある鳥山ミリタリー二足ブーツ（太短・力強いシルエット！）
    for (const side of [-1, 1]) {
      const legPivot = new THREE.Group();
      legPivot.position.set(0.0, -0.24, side * 0.37);

      addMilitaryDrumJoint(legPivot, 0, 0, 0, 0.145, 0.2, 'z', gunmetalMat, brassMat);
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.165, 0.22, 8, 14), creamMat);
      thigh.position.set(0.03, -0.22, 0);
      thigh.rotation.z = 0.16;

      addBellowsJoint(legPivot, 0.06, -0.44, 0, 0.145, 3, 0.055, 'y', rubberMat);
      const kneePad = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 12), oliveMat);
      kneePad.scale.set(0.75, 1.0, 1.0);
      kneePad.position.set(0.19, -0.44, 0);

      const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.28, 8, 14), oliveMat);
      shin.position.set(0.0, -0.73, 0);
      shin.rotation.z = -0.14;

      const ankleRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.032, 8, 16), accentOrangeMat);
      ankleRing.rotation.x = Math.PI / 2;
      ankleRing.position.set(0.0, -0.88, 0);

      const boot = new THREE.Mesh(makeChunkyBox(0.62, 0.26, 0.4, 0.11), oliveMat);
      boot.position.set(0.1, -1.0, 0);
      const toeBumper = new THREE.Mesh(makeChunkyBox(0.2, 0.22, 0.36, 0.09), creamMat);
      toeBumper.position.set(0.35, -1.0, 0);
      const sole = new THREE.Mesh(makeChunkyBox(0.58, 0.08, 0.36, 0.03), rubberMat);
      sole.position.set(0.1, -1.13, 0);

      legPivot.add(thigh, kneePad, shin, ankleRing, boot, toeBumper, sole);
      bodyGroup.add(legPivot);
      registerLimb(legPivot, side < 0 ? 'legL' : 'legR', 0);
    }

    mount = {
      singleWeaponPos: [0.38, 0.22, 0.74],
      twinWeaponPos: [0.12, 0.94, 0],
      backpackPos: [-0.56, 0.56, 0],
      sensorPos: [0.04, 1.04, -0.56],
      batteryPos: [-0.36, 0.1, 0],
      coolingPos: [-0.72, 0.76, 0],
      navPos: [0.0, 0.56, 0.96],
      baseHoverY: 1.5,
    };
  }

  const baseHoverY = mount.baseHoverY;

  // 両舷ナビストロボ（控えめな赤緑航空灯）
  const portMat = new THREE.MeshBasicMaterial({ color: 0xd9534f });
  const stbdMat = new THREE.MeshBasicMaterial({ color: 0x5cb874 });
  navStrobeMaterials.push(portMat, stbdMat);
  const navGeo = new THREE.SphereGeometry(0.056, 8, 8);
  const portLight = new THREE.Mesh(navGeo, portMat);
  portLight.position.set(mount.navPos[0], mount.navPos[1], -mount.navPos[2]);
  const stbdLight = new THREE.Mesh(navGeo, stbdMat);
  stbdLight.position.set(mount.navPos[0], mount.navPos[1], mount.navPos[2]);
  bodyGroup.add(portLight, stbdLight);

  // =========================================================================
  // 2. 推進・バックパックユニット（6種：機体背面にぴったり密着するクリーン設計）
  // =========================================================================
  const thrustPlumes: THREE.Mesh[] = [];
  const rcsLeftPlumes: THREE.Mesh[] = [];
  const rcsRightPlumes: THREE.Mesh[] = [];
  const motorDef = MOTORS[loadout.motorId];
  const plumeColor =
    loadout.propulsorId === 'ion_grid_emitter'
      ? 0xf2ca63
      : loadout.propulsorId === 'vector_nozzle_3d'
        ? 0xf08c38
        : 0xe8a64d;

  const packGroup = new THREE.Group();
  packGroup.position.set(mount.backpackPos[0], mount.backpackPos[1], mount.backpackPos[2]);
  bodyGroup.add(packGroup);

  const packCore = new THREE.Mesh(makeChunkyBox(0.38, 0.48, 0.62, 0.11), darkOliveMat);
  packGroup.add(packCore);
  addRoundHatch(packGroup, -0.2, 0, 0, 0.16, 'x', creamMat, gunmetalMat);

  if (loadout.propulsorId === 'triblade_carbon') {
    for (const side of [-1, 1]) {
      const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.72, 10), gunmetalMat);
      boom.rotation.x = Math.PI / 2;
      boom.position.set(-0.08, 0.3, side * 0.46);
      const guard = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.036, 8, 20), accentOrangeMat);
      guard.rotation.x = Math.PI / 2;
      guard.position.set(-0.1, 0.34, side * 0.78);
      const rotorHub = new THREE.Group();
      rotorHub.position.set(-0.1, 0.36, side * 0.78);
      rotorHub.userData.reverseSpin = side > 0;
      const bladeA = new THREE.Mesh(makeChunkyBox(0.48, 0.022, 0.08, 0.01), steelMat);
      const bladeB = new THREE.Mesh(makeChunkyBox(0.08, 0.022, 0.48, 0.01), steelMat);
      rotorHub.add(bladeA, bladeB);
      rotorMeshes.push(rotorHub);
      packGroup.add(boom, guard, rotorHub);
    }
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.2, 14), gunmetalMat);
    bell.rotation.z = Math.PI / 2;
    bell.position.set(-0.24, -0.06, 0);
    const plume = makePlumeMesh(plumeColor, 0.13, 0.78);
    plume.position.set(-0.36, -0.06, 0);
    thrustPlumes.push(plume);
    packGroup.add(bell, plume);
  } else if (loadout.propulsorId === 'coaxial_contra') {
    for (const side of [-1, 1]) {
      const duct = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.38, 18), oliveMat);
      duct.rotation.z = Math.PI / 2;
      duct.position.set(-0.16, 0.04, side * 0.44);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.036, 8, 20), accentOrangeMat);
      lip.rotation.y = Math.PI / 2;
      lip.position.set(-0.35, 0.04, side * 0.44);
      const fan = new THREE.Group();
      fan.position.set(-0.18, 0.04, side * 0.44);
      fan.rotation.z = Math.PI / 2;
      fan.userData.reverseSpin = side > 0;
      const fb1 = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.025, 0.065), steelMat);
      const fb2 = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.025, 0.38), steelMat);
      fan.add(fb1, fb2);
      rotorMeshes.push(fan);
      const plume = makePlumeMesh(plumeColor, 0.14, 0.92);
      plume.position.set(-0.38, 0.04, side * 0.44);
      thrustPlumes.push(plume);
      packGroup.add(duct, lip, fan, plume);
    }
  } else if (loadout.propulsorId === 'ducted_quad_fan') {
    // コンパクトで愛嬌のある双発丸ノズル・ジェットバックパック
    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.42, 10, 16), creamMat);
      pod.rotation.z = Math.PI / 2;
      pod.position.set(-0.16, 0.04, side * 0.38);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.032, 8, 18), accentOrangeMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(-0.04, 0.04, side * 0.38);
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.16, 14), gunmetalMat);
      noz.rotation.z = Math.PI / 2;
      noz.position.set(-0.44, 0.04, side * 0.38);
      const plume = makePlumeMesh(plumeColor, 0.13, 0.96);
      plume.position.set(-0.52, 0.04, side * 0.38);
      thrustPlumes.push(plume);
      packGroup.add(pod, ring, noz, plume);
    }
  } else if (loadout.propulsorId === 'vector_nozzle_3d') {
    for (const side of [-1, 1]) {
      const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.68, 16), oliveMat);
      jet.rotation.z = Math.PI / 2;
      jet.position.set(-0.22, 0.04, side * 0.38);
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.22, 14), sootMat);
      noz.rotation.z = Math.PI / 2;
      noz.position.set(-0.64, 0.04, side * 0.38);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.036, 8, 16), accentOrangeMat);
      collar.rotation.y = Math.PI / 2;
      collar.position.set(-0.44, 0.04, side * 0.38);
      const plume = makePlumeMesh(0xf08c38, 0.17, 1.28);
      plume.position.set(-0.76, 0.04, side * 0.38);
      thrustPlumes.push(plume);
      packGroup.add(jet, noz, collar, plume);
    }
  } else if (loadout.propulsorId === 'impeller_rcs_pack') {
    for (const side of [-1, 1]) {
      const pylon = new THREE.Mesh(makeChunkyBox(0.18, 0.12, 0.42, 0.04), gunmetalMat);
      pylon.position.set(0.0, 0.16, side * 0.36);
      const nacelle = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.38, 8, 14), creamMat);
      nacelle.rotation.z = Math.PI / 2 + 0.22;
      nacelle.position.set(-0.08, 0.18, side * 0.6);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.032, 8, 16), accentOrangeMat);
      band.rotation.y = Math.PI / 2;
      band.position.set(0.02, 0.2, side * 0.6);
      const plume = makePlumeMesh(plumeColor, 0.14, 0.98);
      plume.position.set(-0.42, 0.1, side * 0.6);
      thrustPlumes.push(plume);
      packGroup.add(pylon, nacelle, band, plume);
    }
  } else {
    // ion_grid_emitter
    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), creamMat);
      pod.scale.set(1.24, 0.88, 0.9);
      pod.position.set(-0.18, 0.04, side * 0.38);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.036, 8, 16), accentOrangeMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(-0.44, 0.04, side * 0.38);
      const plume = makePlumeMesh(0xf2ca63, 0.15, 1.15);
      plume.position.set(-0.48, 0.04, side * 0.38);
      thrustPlumes.push(plume);
      packGroup.add(pod, ring, plume);
    }
  }

  for (const side of [-1, 1]) {
    const rcsPod = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.16, 10), gunmetalMat);
    rcsPod.rotation.x = Math.PI / 2;
    rcsPod.position.set(-0.08, 0.0, side * 0.38);
    const rcsPlume = makeRcsPlumeMesh(side);
    rcsPlume.position.set(-0.08, 0.0, side * 0.46);
    if (side < 0) rcsLeftPlumes.push(rcsPlume);
    else rcsRightPlumes.push(rcsPlume);
    packGroup.add(rcsPod, rcsPlume);
  }

  // =========================================================================
  // 3. センサー（5種：独立ハードポイントにすっきり搭載、アンテナと非干渉）
  // =========================================================================
  const sensorGroup = new THREE.Group();
  sensorGroup.position.set(mount.sensorPos[0], mount.sensorPos[1], mount.sensorPos[2]);
  bodyGroup.add(sensorGroup);

  const sensorStem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.16, 10), gunmetalMat);
  sensorStem.position.y = -0.08;
  sensorGroup.add(sensorStem);

  if (loadout.sensorId === 'laser_designator') {
    const turret = new THREE.Group();
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.16, 16), gunmetalMat);
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
      accentOrangeMat,
    );
    cap.position.y = 0.08;
    const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.05, 16), eyeLensMat);
    turret.add(drum, cap, eye);
    rotorMeshes.push(turret);
    sensorGroup.add(turret);
  } else if (loadout.sensorId === 'aesa_radar') {
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.1, 18), creamMat);
    dish.rotation.z = -0.32;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.028, 8, 18), accentOrangeMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.04;
    sensorGroup.add(dish, rim);
  } else if (loadout.sensorId === 'neural_fcs') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), accentOrangeMat);
    dome.position.y = 0.08;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.026, 8, 18), steelMat);
    ring.position.y = 0.08;
    rotorMeshes.push(ring);
    sensorGroup.add(dome, ring);
  } else if (loadout.sensorId === 'flir_wide') {
    const pod = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 14), oliveMat);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), eyeLensMat);
    lens.position.set(0.1, 0, 0);
    sensorGroup.add(pod, lens);
  } else {
    const box = new THREE.Mesh(makeChunkyBox(0.16, 0.12, 0.22, 0.04), gunmetalMat);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), eyeLensMat);
    eye.position.set(0.08, 0, 0);
    sensorGroup.add(box, eye);
  }

  if (loadout.avionicsId === 'cmg_stabilizer') {
    const cmgRing = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.042, 8, 22), brassMat);
    cmgRing.rotation.x = Math.PI / 2;
    cmgRing.position.set(0, 0.34, 0);
    rotorMeshes.push(cmgRing);
    packGroup.add(cmgRing);
  } else if (loadout.avionicsId === 'neural_fbw' || loadout.avionicsId === 'ring_laser_gyro') {
    for (const side of [-1, 1]) {
      addWhipAntenna(packGroup, -0.06, 0.24, side * 0.28, 0.44, gunmetalMat, accentOrangeMat);
    }
  }

  // =========================================================================
  // 4. バッテリー／燃料タンク（5種）＋ 冷却放熱装置（5種：すっきり配置）
  // =========================================================================
  const battGroup = new THREE.Group();
  battGroup.position.set(mount.batteryPos[0], mount.batteryPos[1], mount.batteryPos[2]);
  bodyGroup.add(battGroup);

  if (loadout.batteryId === 'flywheel_sc_pwr') {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.18, 18), gunmetalMat);
    drum.rotation.z = Math.PI / 2;
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.04, 8, 20), brassMat);
    wheel.rotation.y = Math.PI / 2;
    wheel.position.x = -0.11;
    rotorMeshes.push(wheel);
    battGroup.add(drum, wheel);
  } else if (loadout.batteryId === 'fuel_cell_hb') {
    for (const side of [-1, 1]) {
      const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.34, 10, 14), creamMat);
      tank.position.set(-0.12, 0, side * 0.22);
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.024, 6, 14), accentOrangeMat);
      strap.rotation.x = Math.PI / 2;
      strap.position.set(-0.12, 0, side * 0.22);
      battGroup.add(tank, strap);
    }
  } else if (loadout.batteryId === 'supercap_burst') {
    for (const side of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.32, 8, 12), steelMat);
      cap.position.set(-0.1, 0, side * 0.2);
      battGroup.add(cap);
    }
  } else {
    const pack = new THREE.Mesh(makeChunkyBox(0.18, 0.2, 0.36, 0.05), darkOliveMat);
    pack.position.set(-0.08, 0, 0);
    const clasp = new THREE.Mesh(makeChunkyBox(0.2, 0.05, 0.14, 0.015), brassMat);
    clasp.position.set(-0.08, 0.04, 0);
    battGroup.add(pack, clasp);
  }

  const coolGroup = new THREE.Group();
  coolGroup.position.set(mount.coolingPos[0], mount.coolingPos[1], mount.coolingPos[2]);
  bodyGroup.add(coolGroup);

  if (loadout.coolingId === 'phase_radiator_wing') {
    const radMat = makeMilitaryMat(0x889289, { roughness: 0.62, metalness: 0.4 });
    thermalMaterials.push(radMat);
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(makeChunkyBox(0.68, 0.06, 0.38, 0.025), radMat);
      wing.position.set(-0.16, 0.1, side * 0.52);
      wing.rotation.x = side * 0.36;
      coolGroup.add(wing);
    }
  } else if (loadout.coolingId === 'pcm_thermal_sink') {
    const finMat = makeMilitaryMat(0x6e7470, { roughness: 0.56, metalness: 0.54 });
    thermalMaterials.push(finMat);
    for (let i = -2; i <= 2; i++) {
      const fin = new THREE.Mesh(makeChunkyBox(0.42, 0.18, 0.045, 0.015), finMat);
      fin.position.set(-0.1, 0.06, i * 0.12);
      coolGroup.add(fin);
    }
  } else if (loadout.coolingId === 'micro_liquid_loop') {
    const coolantMat = makeMilitaryMat(0x4b7470, { roughness: 0.58, metalness: 0.42 });
    thermalMaterials.push(coolantMat);
    for (const side of [-1, 1]) {
      const rad = new THREE.Mesh(makeChunkyBox(0.28, 0.18, 0.18, 0.04), coolantMat);
      rad.position.set(-0.14, 0.04, side * 0.28);
      coolGroup.add(rad);
    }
  } else if (loadout.coolingId === 'cu_vapor_chamber') {
    const cuSink = makeMilitaryMat(0xb37442, { roughness: 0.5, metalness: 0.58 });
    thermalMaterials.push(cuSink);
    const plate = new THREE.Mesh(makeChunkyBox(0.4, 0.1, 0.46, 0.035), cuSink);
    plate.position.set(-0.08, 0.06, 0);
    coolGroup.add(plate);
  } else {
    const heatMat = makeMilitaryMat(0x636866, { roughness: 0.62, metalness: 0.5 });
    thermalMaterials.push(heatMat);
    for (const side of [-1, 1]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.4, 10), heatMat);
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(-0.08, 0.06, side * 0.2);
      coolGroup.add(pipe);
    }
  }

  // =========================================================================
  // 5. ミリタリー丸型16種武装（手首・砲塔へ自然に密着するマウントクレードル付き）
  // =========================================================================
  const weaponGroup = new THREE.Group();
  const isTwinPod = TWIN_POD_WEAPONS.has(loadout.weaponId);
  const wPos = isTwinPod ? mount.twinWeaponPos : mount.singleWeaponPos;
  const baseWeaponX = wPos[0];
  weaponGroup.position.set(wPos[0], wPos[1], wPos[2]);
  bodyGroup.add(weaponGroup);

  const weaponDef = WEAPONS[loadout.weaponId];
  const weaponAccent = new THREE.Color(weaponDef.color).getHex();

  // 単装武装の接続クレードル（武器が宙に浮かないよう手首／砲塔へ接続）
  if (!isTwinPod) {
    const cradle = new THREE.Mesh(makeChunkyBox(0.28, 0.2, 0.24, 0.05), gunmetalMat);
    cradle.position.set(0.1, 0, 0);
    weaponGroup.add(cradle);
  }

  let muzzleX = 1.68;
  switch (loadout.weaponId) {
    case 'autocannon_20': {
      const shroud = new THREE.Mesh(makeChunkyBox(0.92, 0.26, 0.32, 0.07), gunmetalMat);
      shroud.position.set(0.48, 0, 0);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.036, 8, 16), accentOrangeMat);
      collar.rotation.y = Math.PI / 2;
      collar.position.set(0.84, 0, 0);
      const jacket = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.56, 14), oliveMat);
      jacket.rotation.z = Math.PI / 2;
      jacket.position.set(1.06, 0, 0);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.072, 1.08, 14), steelMat);
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(1.16, 0, 0);
      const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.18, 12), sootMat);
      brake.rotation.z = Math.PI / 2;
      brake.position.set(1.68, 0, 0);
      // 鳥山ミリタリー定番の丸ドラム弾倉
      const ammoDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.22, 16), creamMat);
      ammoDrum.rotation.x = Math.PI / 2;
      ammoDrum.position.set(0.46, -0.06, 0.26);
      const drumHub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.24, 12), brassMat);
      drumHub.rotation.x = Math.PI / 2;
      drumHub.position.set(0.46, -0.06, 0.26);
      weaponGroup.add(shroud, collar, jacket, barrel, brake, ammoDrum, drumHub);
      muzzleX = 1.8;
      break;
    }
    case 'burst_127': {
      const receiver = new THREE.Mesh(makeChunkyBox(0.88, 0.24, 0.28, 0.06), gunmetalMat);
      receiver.position.set(0.48, 0, 0);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.26, 0.3), accentOrangeMat);
      band.position.set(0.74, 0, 0);
      const longBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.068, 1.56, 14), steelMat);
      longBarrel.rotation.z = Math.PI / 2;
      longBarrel.position.set(1.28, 0, 0);
      const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.46, 12), oliveMat);
      scope.rotation.z = Math.PI / 2;
      scope.position.set(0.62, 0.19, 0);
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), eyeLensMat);
      lens.position.set(0.85, 0.19, 0);
      weaponGroup.add(receiver, band, longBarrel, scope, lens);
      muzzleX = 2.1;
      break;
    }
    case 'gau19_rotary': {
      const breech = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.48, 18), gunmetalMat);
      breech.rotation.z = Math.PI / 2;
      breech.position.set(0.4, 0, 0);
      const orangeBand = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.036, 8, 18), accentOrangeMat);
      orangeBand.rotation.y = Math.PI / 2;
      orangeBand.position.set(0.54, 0, 0);
      const cluster = new THREE.Group();
      cluster.position.set(1.22, 0, 0);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6;
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.24, 8), steelMat);
        b.rotation.z = Math.PI / 2;
        b.position.set(0, Math.sin(a) * 0.1, Math.cos(a) * 0.1);
        cluster.add(b);
      }
      for (const cx of [-0.14, 0.38]) {
        const clampRing = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.1, 16), gunmetalMat);
        clampRing.rotation.z = Math.PI / 2;
        clampRing.position.set(cx, 0, 0);
        cluster.add(clampRing);
      }
      weaponGroup.add(breech, orangeBand, cluster);
      muzzleX = 1.92;
      break;
    }
    case 'flechette_pod': {
      const housing = new THREE.Mesh(makeChunkyBox(0.92, 0.36, 0.56, 0.1), oliveMat);
      housing.position.set(0.58, 0, 0);
      const trim = new THREE.Mesh(makeChunkyBox(0.14, 0.4, 0.6, 0.04), accentOrangeMat);
      trim.position.set(0.92, 0, 0);
      weaponGroup.add(housing, trim);
      const offsets: [number, number][] = [
        [0.07, 0],
        [0.07, -0.16],
        [0.07, 0.16],
        [-0.07, -0.09],
        [-0.07, 0.09],
      ];
      for (const [oy, oz] of offsets) {
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.58, 12), steelMat);
        tube.rotation.z = Math.PI / 2;
        tube.position.set(1.08, oy, oz);
        weaponGroup.add(tube);
      }
      muzzleX = 1.44;
      break;
    }
    case 'airburst_30': {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.23, 0.76, 16), gunmetalMat);
      body.rotation.z = Math.PI / 2;
      body.position.set(0.48, 0, 0);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.036, 8, 18), accentOrangeMat);
      collar.rotation.y = Math.PI / 2;
      collar.position.set(0.74, 0, 0);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.14, 0.82, 16), steelMat);
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(1.14, 0, 0);
      const capsule = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.28, 8, 12), accentOrangeMat);
      capsule.rotation.z = Math.PI / 2;
      capsule.position.set(1.58, 0, 0);
      weaponGroup.add(body, collar, barrel, capsule);
      muzzleX = 1.82;
      break;
    }
    case 'fpv_bomblet': {
      for (const side of [-1, 1]) {
        const rack = new THREE.Mesh(makeChunkyBox(0.82, 0.2, 0.3, 0.06), gunmetalMat);
        rack.position.set(0.48, 0.06, side * 0.76);
        const bomb = new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.48, 8, 12), accentOrangeMat);
        bomb.rotation.z = Math.PI / 2;
        bomb.position.set(0.76, -0.05, side * 0.76);
        const nose = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), creamMat);
        nose.position.set(1.06, -0.05, side * 0.76);
        weaponGroup.add(rack, bomb, nose);
      }
      muzzleX = 1.24;
      break;
    }
    case 'apkws_rocket': {
      for (const side of [-1, 1]) {
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.0, 16), oliveMat);
        pod.rotation.z = Math.PI / 2;
        pod.position.set(0.56, 0.06, side * 0.78);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.032, 8, 16), accentOrangeMat);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(0.96, 0.06, side * 0.78);
        const face = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.07, 14), creamMat);
        face.rotation.z = Math.PI / 2;
        face.position.set(1.08, 0.06, side * 0.78);
        weaponGroup.add(pod, ring, face);
      }
      muzzleX = 1.24;
      break;
    }
    case 'coilgun_35': {
      const breech = new THREE.Mesh(makeChunkyBox(0.84, 0.34, 0.46, 0.09), gunmetalMat);
      breech.position.set(0.42, 0, 0);
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(makeChunkyBox(1.72, 0.12, 0.11, 0.035), steelMat);
        rail.position.set(1.2, 0, side * 0.15);
        weaponGroup.add(rail);
      }
      for (let c = 0; c < 4; c++) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(0.19, 0.04, 8, 18),
          c % 2 === 0 ? accentOrangeMat : brassMat,
        );
        ring.rotation.y = Math.PI / 2;
        ring.position.set(0.76 + c * 0.36, 0, 0);
        weaponGroup.add(ring);
      }
      muzzleX = 2.18;
      break;
    }
    case 'mam_l_glide': {
      for (const side of [-1, 1]) {
        const pylon = new THREE.Mesh(makeChunkyBox(0.74, 0.12, 0.22, 0.04), gunmetalMat);
        pylon.position.set(0.46, 0.08, side * 0.78);
        const munition = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.82, 8, 14), creamMat);
        munition.rotation.z = Math.PI / 2;
        munition.position.set(0.76, -0.04, side * 0.78);
        const seeker = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), accentOrangeMat);
        seeker.position.set(1.24, -0.04, side * 0.78);
        weaponGroup.add(pylon, munition, seeker);
      }
      muzzleX = 1.4;
      break;
    }
    case 'lancet_loiter': {
      const rail = new THREE.Mesh(makeChunkyBox(1.22, 0.14, 0.24, 0.045), gunmetalMat);
      rail.position.set(0.5, 0.14, 0);
      const subBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.74, 8, 12), creamMat);
      subBody.rotation.z = Math.PI / 2;
      subBody.position.set(0.7, 0.3, 0);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), accentOrangeMat);
      nose.position.set(1.12, 0.3, 0);
      const xWing1 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.52, 0.04), oliveMat);
      xWing1.rotation.x = Math.PI / 4;
      xWing1.position.set(0.76, 0.3, 0);
      const xWing2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.52, 0.04), oliveMat);
      xWing2.rotation.x = -Math.PI / 4;
      xWing2.position.set(0.76, 0.3, 0);
      weaponGroup.add(rail, subBody, nose, xWing1, xWing2);
      muzzleX = 1.28;
      break;
    }
    case 'ba7_tandem': {
      for (const side of [-1, 1]) {
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 1.32, 14), oliveMat);
        tube.rotation.z = Math.PI / 2;
        tube.position.set(0.66, 0.1, side * 0.78);
        const warhead = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), accentOrangeMat);
        warhead.position.set(1.36, 0.1, side * 0.78);
        weaponGroup.add(tube, warhead);
      }
      muzzleX = 1.56;
      break;
    }
    case 'brimstone_salvo': {
      for (const side of [-1, 1]) {
        const rack = new THREE.Mesh(makeChunkyBox(0.96, 0.22, 0.48, 0.06), oliveMat);
        rack.position.set(0.52, 0.1, side * 0.78);
        weaponGroup.add(rack);
        for (const dz of [-0.12, 0.12]) {
          const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.88, 8, 12), creamMat);
          m.rotation.z = Math.PI / 2;
          m.position.set(0.78, 0.06, side * 0.78 + dz);
          const dome = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), accentOrangeMat);
          dome.position.set(1.28, 0.06, side * 0.78 + dz);
          weaponGroup.add(m, dome);
        }
      }
      muzzleX = 1.44;
      break;
    }
    case 'spike_nlos': {
      const box = new THREE.Mesh(makeChunkyBox(1.14, 0.36, 0.48, 0.09), oliveMat);
      box.position.set(0.56, 0.12, 0);
      const collar = new THREE.Mesh(makeChunkyBox(0.16, 0.4, 0.52, 0.045), accentOrangeMat);
      collar.position.set(1.0, 0.12, 0);
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), eyeLensMat);
      lens.position.set(1.16, 0.12, 0);
      weaponGroup.add(box, collar, lens);
      muzzleX = 1.36;
      break;
    }
    case 'pulse_laser': {
      const emitterBody = new THREE.Mesh(makeChunkyBox(1.04, 0.3, 0.34, 0.08), creamMat);
      emitterBody.position.set(0.56, 0, 0);
      const lensBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.15, 1.06, 16), steelMat);
      lensBarrel.rotation.z = Math.PI / 2;
      lensBarrel.position.set(1.12, 0, 0);
      const focusLens = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 12), eyeLensMat);
      focusLens.position.set(1.7, 0, 0);
      const coilBand = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.036, 8, 16), accentOrangeMat);
      coilBand.rotation.y = Math.PI / 2;
      coilBand.position.set(1.3, 0, 0);
      weaponGroup.add(emitterBody, lensBarrel, focusLens, coilBand);
      muzzleX = 1.88;
      break;
    }
    case 'ew_hpm_emitter': {
      const gen = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.23, 0.64, 16), gunmetalMat);
      gen.rotation.z = Math.PI / 2;
      gen.position.set(0.44, 0.04, 0);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.036, 8, 18), accentOrangeMat);
      band.rotation.y = Math.PI / 2;
      band.position.set(0.66, 0.04, 0);
      const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.15, 0.26, 18), creamMat);
      dish.rotation.z = -Math.PI / 2;
      dish.position.set(0.98, 0.04, 0);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.038, 8, 20), brassMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(1.12, 0.04, 0);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), eyeLensMat);
      core.position.set(1.12, 0.04, 0);
      weaponGroup.add(gen, band, dish, ring, core);
      muzzleX = 1.36;
      break;
    }
    case 'micro_missile':
    default: {
      for (const side of [-1, 1]) {
        const pod = new THREE.Mesh(makeChunkyBox(0.92, 0.32, 0.38, 0.08), oliveMat);
        pod.position.set(0.4, 0.12, side * 0.78);
        weaponGroup.add(pod);
        for (const tz of [-0.09, 0.09]) {
          const warhead = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), accentOrangeMat);
          warhead.position.set(0.9, 0.12, side * 0.78 + tz);
          weaponGroup.add(warhead);
        }
      }
      muzzleX = 1.12;
      break;
    }
  }

  // 発砲マズルフラッシュ（射撃瞬間のみ温かく発光）
  const muzzleGeo = new THREE.OctahedronGeometry(0.4, 1);
  const muzzleMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(weaponAccent).lerp(new THREE.Color(0xffd87a), 0.48).multiplyScalar(1.55),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const muzzleFlash = new THREE.Mesh(muzzleGeo, muzzleMat);
  muzzleFlash.position.set(muzzleX, 0, 0);
  muzzleFlash.userData.noShadow = true;
  weaponGroup.add(muzzleFlash);

  let aimCone: THREE.Mesh | null = null;
  if (options.includeAimCone) {
    const coneLen = Math.min(34, weaponDef.maxRange * 0.065);
    const coneGeo = createAimConeGeometry(coneLen, BASE_AIM_CONE_HALF_ANGLE);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xe89b38,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    aimCone = new THREE.Mesh(coneGeo, coneMat);
    aimCone.position.set(baseWeaponX + muzzleX * 0.7, -0.1, 0);
    aimCone.userData.noShadow = true;
    bodyGroup.add(aimCone);
  }

  bodyGroup.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh && !mesh.userData?.noShadow) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });

  void motorDef;

  return {
    root,
    bodyGroup,
    weaponGroup,
    shadowDisc,
    muzzleFlash,
    thrustPlumes,
    rcsLeftPlumes,
    rcsRightPlumes,
    rotorMeshes,
    animatedLimbs,
    navStrobeMaterials,
    thermalMaterials,
    bodyMaterials,
    aimCone,
    baseWeaponX,
    baseHoverY,
  };
}

export function updateDroneRigVisuals(
  rig: DroneMeshRig,
  v: DroneVisualUpdate,
): void {
  rig.root.visible = v.alive;
  if (!v.alive) return;

  rig.root.position.set(v.worldX, 0, v.worldZ);
  rig.root.rotation.y = -v.angle;

  const stabilityPenalty = Math.max(0, 1 - v.stability / 100);
  const hoverBob = Math.sin(v.elapsed * 4.5 + v.worldX * 0.2) * 0.09;
  const jitter = stabilityPenalty * Math.sin(v.elapsed * 32) * 0.07;
  const altY = v.worldY ?? rig.baseHoverY;
  rig.bodyGroup.position.y = altY + hoverBob + jitter;
  rig.bodyGroup.rotation.z = v.pitch;
  rig.bodyGroup.rotation.x = v.roll;

  const altFade = Math.max(0.16, 1 - Math.max(0, altY - 2.0) * 0.032);
  rig.shadowDisc.scale.setScalar(0.55 + altFade * 0.45);
  (rig.shadowDisc.material as THREE.MeshBasicMaterial).opacity = 0.36 * altFade;

  const boostVal = v.boostIntensity ?? 0;
  const rotorSpeed = 16 + v.thrustIntensity * 18 + boostVal * 16;
  for (const r of rig.rotorMeshes) {
    const sign = r.userData?.reverseSpin ? -1 : 1;
    r.rotation.y = v.elapsed * rotorSpeed * sign;
  }

  // 鳥山メカ可動アニメーション
  const moveRate = 5.5 + v.thrustIntensity * 7.5 + boostVal * 6.0;
  const flightSweep = v.thrustIntensity * 0.34 + boostVal * 0.26;
  for (const limb of rig.animatedLimbs) {
    const o = limb.obj;
    switch (limb.kind) {
      case 'legL':
        o.rotation.z = limb.baseRotZ - 0.1 - flightSweep + Math.sin(v.elapsed * 4.0) * 0.08;
        break;
      case 'legR':
        o.rotation.z = limb.baseRotZ - 0.14 - flightSweep - Math.sin(v.elapsed * 4.0) * 0.08;
        break;
      case 'armL':
        o.rotation.z = limb.baseRotZ + Math.sin(v.elapsed * 3.2) * 0.06;
        break;
      case 'armR':
        o.rotation.z = limb.baseRotZ + v.recoilAnim * 0.12;
        break;
      case 'quadLeg': {
        const strideAmp = 0.16 + v.thrustIntensity * 0.32 + boostVal * 0.2;
        o.rotation.z = limb.baseRotZ + Math.sin(v.elapsed * moveRate + limb.phase) * strideAmp;
        break;
      }
      case 'insectLeg': {
        const waveAmp = 0.1 + v.thrustIntensity * 0.14;
        o.rotation.z = limb.baseRotZ + Math.sin(v.elapsed * (moveRate * 1.35) + limb.phase) * waveAmp;
        break;
      }
      case 'spiderLeg': {
        const gaitAmp = 0.1 + v.thrustIntensity * 0.18;
        o.rotation.x = limb.baseRotX + Math.sin(v.elapsed * moveRate + limb.phase) * gaitAmp;
        break;
      }
      case 'heavyLeg': {
        const stompAmp = 0.07 + v.thrustIntensity * 0.12;
        o.rotation.z = limb.baseRotZ + Math.sin(v.elapsed * (moveRate * 0.72) + limb.phase) * stompAmp;
        break;
      }
      case 'insectWingL':
      case 'insectWingR': {
        const sign = limb.kind === 'insectWingL' ? -1 : 1;
        const buzz = Math.sin(v.elapsed * (34 + v.thrustIntensity * 22 + boostVal * 18) + limb.phase);
        o.rotation.x = limb.baseRotX + sign * (0.28 + buzz * (0.32 + v.thrustIntensity * 0.16));
        break;
      }
      case 'avianWingL':
      case 'avianWingR': {
        const sign = limb.kind === 'avianWingL' ? -1 : 1;
        const flap = Math.sin(v.elapsed * (5.2 + v.thrustIntensity * 4.5)) * (0.22 - boostVal * 0.12);
        o.rotation.x = limb.baseRotX + sign * flap;
        o.rotation.y = limb.baseRotY + sign * (-boostVal * 0.28 - v.thrustIntensity * 0.1);
        break;
      }
      case 'batWingL':
      case 'batWingR': {
        const sign = limb.kind === 'batWingL' ? -1 : 1;
        const beat = Math.sin(v.elapsed * (6.2 + v.thrustIntensity * 4.0)) * 0.22;
        o.rotation.x = limb.baseRotX + sign * beat;
        o.rotation.y = limb.baseRotY + sign * (-boostVal * 0.24);
        break;
      }
      case 'binderUL':
      case 'binderUR':
      case 'binderLL':
      case 'binderLR': {
        const flare = (v.overdrive ? 0.3 : 0) + boostVal * 0.22 + v.thrustIntensity * 0.08;
        const isLeft = limb.kind === 'binderUL' || limb.kind === 'binderLL';
        const isUpper = limb.kind === 'binderUL' || limb.kind === 'binderUR';
        o.rotation.y = limb.baseRotY + (isLeft ? flare : -flare);
        o.rotation.x = limb.baseRotX + (isUpper ? 1 : -1) * (isLeft ? -flare : flare) * 0.4;
        break;
      }
      case 'tail':
        o.rotation.y = limb.baseRotY + Math.sin(v.elapsed * 5.0) * (0.22 + v.thrustIntensity * 0.18);
        o.rotation.z = limb.baseRotZ + Math.cos(v.elapsed * 3.5) * 0.08;
        break;
      case 'antenna':
        o.rotation.z = limb.baseRotZ + Math.sin(v.elapsed * 7.5 + limb.phase) * 0.12;
        break;
    }
  }

  const strobeOn =
    v.elapsed % 1.4 < 0.16 || (v.elapsed % 1.4 > 0.24 && v.elapsed % 1.4 < 0.34);
  for (let i = 0; i < rig.navStrobeMaterials.length; i++) {
    rig.navStrobeMaterials[i].color.setHex(
      i === 0
        ? strobeOn
          ? 0xe05a47
          : 0x5c2624
        : strobeOn
          ? 0x5cb874
          : 0x264d2b,
    );
  }

  rig.weaponGroup.position.x = rig.baseWeaponX - v.recoilAnim * 0.28;

  const muzzleMat = rig.muzzleFlash.material as THREE.MeshBasicMaterial;
  if (v.muzzleFlash > 0) {
    const s = 0.85 + Math.random() * 0.75;
    rig.muzzleFlash.scale.set(s * 1.5, s, s);
    muzzleMat.opacity = 0.92;
  } else {
    muzzleMat.opacity = 0;
  }

  const boost = (v.overdrive ? 1.5 : v.cooling ? 0.45 : 1.0) + boostVal * 0.9;
  const flicker = 0.85 + Math.random() * 0.3;
  const plumeScaleX = Math.max(0.2, (v.thrustIntensity + boostVal * 0.6) * boost * flicker);
  for (const plume of rig.thrustPlumes) {
    plume.scale.set(
      plumeScaleX,
      0.8 + (v.thrustIntensity + boostVal) * 0.35,
      0.8 + (v.thrustIntensity + boostVal) * 0.35,
    );
    const mat = plume.material as THREE.MeshBasicMaterial;
    mat.opacity = 0.32 + Math.min(0.58, (v.thrustIntensity + boostVal) * 0.58 * boost);
    if (v.cooling) {
      mat.color.setHex(0xb8c8c4);
    } else if (boostVal > 0.35 || v.overdrive) {
      mat.color.setHex(0xffb84d);
    } else {
      mat.color.setHex((plume.userData.baseColor as number) ?? 0xf2993f);
    }
  }

  for (const rcs of rig.rcsLeftPlumes) {
    const mat = rcs.material as THREE.MeshBasicMaterial;
    mat.opacity = v.rcsLeftPulse * 0.75;
    rcs.scale.setScalar(0.5 + v.rcsLeftPulse * 0.8);
  }
  for (const rcs of rig.rcsRightPlumes) {
    const mat = rcs.material as THREE.MeshBasicMaterial;
    mat.opacity = v.rcsRightPulse * 0.75;
    rcs.scale.setScalar(0.5 + v.rcsRightPulse * 0.8);
  }

  const glow = v.overheated ? 0.9 : Math.max(0, (v.heatRatio - 0.5) / 0.5) * 0.72;
  for (const tMat of rig.thermalMaterials) {
    if (v.cooling) {
      tMat.emissive.setHex(0x6d98a4);
      tMat.emissiveIntensity = 0.45;
    } else if (glow > 0.05) {
      tMat.emissive.setHex(v.overheated ? 0xc93b2b : 0xc96c2b);
      tMat.emissiveIntensity = glow;
    } else {
      tMat.emissive.setHex(0x000000);
      tMat.emissiveIntensity = 0;
    }
  }

  for (const bMat of rig.bodyMaterials) {
    if (v.hitFlash > 0) {
      bMat.emissive.setHex(0xe8dec8);
      bMat.emissiveIntensity = 0.5;
    } else {
      bMat.emissive.setHex(0x000000);
      bMat.emissiveIntensity = 0;
    }
  }

  if (rig.aimCone) {
    const spreadRatio = Math.max(0.12, v.spreadRad / BASE_AIM_CONE_HALF_ANGLE);
    rig.aimCone.scale.set(1, 1, spreadRatio);
    const coneMat = rig.aimCone.material as THREE.MeshBasicMaterial;
    if (v.stability >= 70) {
      coneMat.color.setHex(0xe89b38);
      coneMat.opacity = 0.18;
    } else if (v.stability >= 45) {
      coneMat.color.setHex(0xe07b39);
      coneMat.opacity = 0.25;
    } else {
      coneMat.color.setHex(0xd6453a);
      coneMat.opacity = 0.32;
    }
  }
}

export function disposeObject3D(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material.dispose();
      }
    }
  });
}
