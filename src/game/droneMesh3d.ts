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
// 高精細ロボット造形用プロシージャルジオメトリ・ヘルパー群
// ============================================================================
function makeBeveledPlate(
  points: [number, number][],
  depth: number,
  bevelSize = 0.028,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  return geo;
}

function makeRoundedBox(
  w: number,
  h: number,
  d: number,
  radius = 0.045,
): RoundedBoxGeometry {
  const maxR = Math.min(w, h, d) * 0.42;
  return new RoundedBoxGeometry(w, h, d, 2, Math.min(radius, maxR));
}

function makePowerCable(
  pts: [number, number, number][],
  radius: number,
  mat: THREE.Material,
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const geo = new THREE.TubeGeometry(curve, 14, radius, 8, false);
  return new THREE.Mesh(geo, mat);
}

function addHydraulicPiston(
  parent: THREE.Object3D,
  p1: [number, number, number],
  p2: [number, number, number],
  outerR: number,
  rodR: number,
  housingMat: THREE.Material,
  chromeMat: THREE.Material,
  capMat: THREE.Material,
): void {
  const a = new THREE.Vector3(...p1);
  const b = new THREE.Vector3(...p2);
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 0.02) return;

  const group = new THREE.Group();
  group.position.copy(a);
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());

  const sleeveLen = len * 0.54;
  const sleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(outerR, outerR * 1.06, sleeveLen, 10),
    housingMat,
  );
  sleeve.position.y = sleeveLen * 0.5;

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(outerR * 1.24, outerR * 1.24, len * 0.09, 10),
    capMat,
  );
  collar.position.y = sleeveLen;

  const rod = new THREE.Mesh(new THREE.CylinderGeometry(rodR, rodR, len * 0.92, 10), chromeMat);
  rod.position.y = len * 0.5;

  const pinA = new THREE.Mesh(new THREE.SphereGeometry(outerR * 1.1, 8, 8), capMat);
  const pinB = new THREE.Mesh(new THREE.SphereGeometry(outerR * 0.95, 8, 8), capMat);
  pinB.position.y = len;

  group.add(sleeve, collar, rod, pinA, pinB);
  parent.add(group);
}

function addServoJointDrum(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  radius: number,
  width: number,
  axis: 'x' | 'y' | 'z',
  frameMat: THREE.Material,
  goldMat: THREE.Material,
): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 14), frameMat);
  const cap1 = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.66, radius * 0.66, width + 0.04, 12), goldMat);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.98, radius * 0.12, 8, 16), goldMat);
  ring.rotation.x = Math.PI / 2;
  g.add(drum, cap1, ring);
  if (axis === 'z') g.rotation.x = Math.PI / 2;
  else if (axis === 'x') g.rotation.z = Math.PI / 2;
  parent.add(g);
}

function addVentLouvers(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  count: number,
  w: number,
  h: number,
  d: number,
  frameMat: THREE.Material,
  glowMat?: THREE.Material,
): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const housing = new THREE.Mesh(makeRoundedBox(w, h, d, 0.02), frameMat);
  g.add(housing);
  if (glowMat) {
    const core = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, h * 0.68, d * 0.75), glowMat);
    core.position.x = 0.015;
    g.add(core);
  }
  const step = h / (count + 1);
  for (let i = 1; i <= count; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(w * 0.32, step * 0.34, d * 0.88), frameMat);
    slat.position.set(w * 0.44, -h * 0.5 + i * step, 0);
    slat.rotation.z = -0.35;
    g.add(slat);
  }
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

function makePhysicalMat(
  color: number,
  options: {
    roughness?: number;
    metalness?: number;
    clearcoat?: number;
    clearcoatRoughness?: number;
    iridescence?: number;
    iridescenceIOR?: number;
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
    toneMapped?: boolean;
  } = {},
): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: options.roughness ?? 0.34,
    metalness: options.metalness ?? 0.52,
    clearcoat: options.clearcoat ?? 0.0,
    clearcoatRoughness: options.clearcoatRoughness ?? 0.22,
    iridescence: options.iridescence ?? 0.0,
    iridescenceIOR: options.iridescenceIOR ?? 1.35,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    side: options.side ?? THREE.FrontSide,
    envMapIntensity: options.envMapIntensity ?? 1.45,
    depthWrite: options.depthWrite ?? true,
    toneMapped: options.toneMapped ?? true,
  });
  if (options.map) {
    mat.map = options.map;
  } else if (options.texSet?.map) {
    mat.map = options.texSet.map;
  }
  if (options.texSet?.normalMap) {
    mat.normalMap = options.texSet.normalMap;
    const ns = options.normalScale ?? 0.72;
    mat.normalScale = new THREE.Vector2(ns, ns);
  } else if (options.texSet?.bumpMap) {
    mat.bumpMap = options.texSet.bumpMap;
    mat.bumpScale = 0.04;
  }
  if (options.texSet?.roughnessMap) {
    mat.roughnessMap = options.texSet.roughnessMap;
  }
  return mat;
}

function makePlumeMesh(color: number, radius: number, length: number): THREE.Mesh {
  const geo = new THREE.ConeGeometry(radius, length, 14);
  geo.rotateZ(Math.PI / 2);
  geo.translate(-length * 0.5, 0, 0);
  const c = new THREE.Color(color).multiplyScalar(1.85);
  const mat = new THREE.MeshBasicMaterial({
    color: c,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.baseColor = color;
  mesh.userData.noShadow = true;
  return mesh;
}

function makeRcsPlumeMesh(sideSign: number): THREE.Mesh {
  const geo = new THREE.ConeGeometry(0.11, 0.58, 8);
  geo.rotateX(sideSign > 0 ? Math.PI / 2 : -Math.PI / 2);
  geo.translate(0, 0, sideSign * 0.29);
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xe0f2fe).multiplyScalar(1.9),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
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

  // 60-30-10 ハイエンド・ロボット PBR マテリアルパレット（クリアコート＋法線マップ＋HDR発光）
  const primaryArmorMat = makePhysicalMat(isPlayer ? 0xd9e4f0 : 0x323947, {
    roughness: 0.3,
    metalness: 0.36,
    clearcoat: 0.76,
    clearcoatRoughness: 0.16,
    texSet: textures.armorMetal,
    normalScale: 0.85,
    envMapIntensity: 1.55,
  });
  const secondaryArmorMat = makePhysicalMat(isPlayer ? 0x1d4f78 : 0x8f1d35, {
    roughness: 0.32,
    metalness: 0.54,
    clearcoat: 0.7,
    clearcoatRoughness: 0.18,
    texSet: textures.armorMetal,
    normalScale: 0.78,
    envMapIntensity: 1.5,
  });
  const carbonMat = makePhysicalMat(isPlayer ? 0x1b2430 : 0x33141e, {
    roughness: 0.28,
    metalness: 0.42,
    clearcoat: 0.82,
    clearcoatRoughness: 0.14,
    texSet: textures.carbonWeave,
    normalScale: 0.82,
    envMapIntensity: 1.45,
  });
  const innerFrameMat = makePhysicalMat(0x1b2330, {
    roughness: 0.32,
    metalness: 0.88,
    texSet: textures.armorMetal,
    normalScale: 0.45,
    envMapIntensity: 1.45,
  });
  const chromeMat = makePhysicalMat(0xeef5fc, {
    roughness: 0.1,
    metalness: 0.98,
    clearcoat: 0.3,
    envMapIntensity: 2.0,
  });
  const goldServoMat = makePhysicalMat(0xeab308, {
    roughness: 0.22,
    metalness: 0.92,
    clearcoat: 0.4,
    envMapIntensity: 1.8,
  });
  const cableMat = makePhysicalMat(0x141b24, {
    roughness: 0.55,
    metalness: 0.35,
    texSet: textures.carbonWeave,
    normalScale: 0.5,
  });

  const accentHex = isPlayer ? 0x22d3ee : 0xfb375e;
  const amberHex = 0xf59e0b;
  const glassLensMat = makePhysicalMat(0x071b2c, {
    roughness: 0.06,
    metalness: 0.92,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    emissive: accentHex,
    emissiveIntensity: 0.9,
    envMapIntensity: 2.2,
  });
  // HDR発光マテリアル（UnrealBloomPassで繊細に発光）
  const hdrEmissiveMat = makePhysicalMat(accentHex, {
    emissive: accentHex,
    emissiveIntensity: 2.4,
    roughness: 0.15,
    metalness: 0.1,
    toneMapped: false,
  });
  const amberGlowMat = makePhysicalMat(amberHex, {
    emissive: amberHex,
    emissiveIntensity: 2.1,
    roughness: 0.2,
    metalness: 0.15,
    toneMapped: false,
  });

  const bodyMaterials: THREE.MeshStandardMaterial[] = [
    primaryArmorMat,
    secondaryArmorMat,
    carbonMat,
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
    insect_mantis: 1.76,
    beast_quad: 1.84,
    alli_std: 1.78,
    gyro_frame: 2.12,
    orbital_ti: 1.98,
    sic_heavy: 2.28,
  };
  const shadowRadius = shadowRadiusMap[loadout.frameId] ?? 1.8;
  const shadowGeo = new THREE.CircleGeometry(shadowRadius, 28);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x020617,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.03;
  shadowDisc.userData.noShadow = true;
  root.add(shadowDisc);

  // =========================================================================
  // 1. ハイディテール・マルチ形態ロボット造形（全8形態）
  // =========================================================================
  let mount: ChassisMountSpec;

  if (loadout.frameId === 'beast_quad') {
    // -----------------------------------------------------------------------
    // 🐺 獣型・四足駆逐フレーム [BEAST] — Zoids / Blade Wolf 級ハイディテール四足ロボ
    // -----------------------------------------------------------------------
    // 内部脊柱フレーム＋肋骨ガード
    const spineCore = new THREE.Mesh(makeRoundedBox(2.02, 0.34, 0.42, 0.06), innerFrameMat);
    spineCore.position.set(-0.18, 0.14, 0);
    bodyGroup.add(spineCore);

    // 彫刻的胸部外装（面取り多角形装甲）
    const chestHull = new THREE.Mesh(
      makeBeveledPlate(
        [
          [-0.45, -0.26],
          [0.58, -0.22],
          [0.72, 0.1],
          [0.44, 0.36],
          [-0.48, 0.34],
        ],
        0.78,
        0.04,
      ),
      primaryArmorMat,
    );
    chestHull.position.set(0.32, 0.18, 0);
    bodyGroup.add(chestHull);

    // 胸部側面ラジエータ鰓スリット＋クローム油圧肋骨
    for (const side of [-1, 1]) {
      const ribGuard = new THREE.Mesh(makeRoundedBox(0.84, 0.44, 0.14, 0.03), secondaryArmorMat);
      ribGuard.position.set(0.34, 0.14, side * 0.46);
      ribGuard.rotation.y = side * -0.14;
      bodyGroup.add(ribGuard);
      addVentLouvers(bodyGroup, 0.68, 0.16, side * 0.46, 3, 0.16, 0.28, 0.12, innerFrameMat, amberGlowMat);
      // 脊柱〜腰部 動力パイプ
      bodyGroup.add(
        makePowerCable(
          [
            [0.2, 0.02, side * 0.34],
            [-0.28, -0.12, side * 0.32],
            [-0.78, 0.02, side * 0.36],
          ],
          0.036,
          cableMat,
        ),
      );
    }

    // 背中装甲プレート群（3連オーバーラップ・ドorsalスケール）
    for (let i = 0; i < 3; i++) {
      const scale = new THREE.Mesh(makeRoundedBox(0.56, 0.14, 0.54 - i * 0.05, 0.03), secondaryArmorMat);
      scale.position.set(0.45 - i * 0.56, 0.54 - i * 0.03, 0);
      scale.rotation.z = 0.12;
      bodyGroup.add(scale);
    }

    // 腰部・後躯装甲
    const pelvis = new THREE.Mesh(
      makeBeveledPlate(
        [
          [-0.46, -0.2],
          [0.42, -0.18],
          [0.36, 0.28],
          [-0.4, 0.26],
        ],
        0.72,
        0.035,
      ),
      primaryArmorMat,
    );
    pelvis.position.set(-0.92, 0.14, 0);
    bodyGroup.add(pelvis);

    // 頸部油圧アクチュエータ＋狼／パンサー型シャープヘッド
    const headGroup = new THREE.Group();
    headGroup.position.set(1.06, 0.46, 0);
    const neckCore = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.52, 12), innerFrameMat);
    neckCore.rotation.z = -0.56;
    neckCore.position.set(-0.08, -0.08, 0);
    addHydraulicPiston(headGroup, [-0.24, -0.26, -0.14], [0.14, -0.02, -0.14], 0.042, 0.022, innerFrameMat, chromeMat, goldServoMat);
    addHydraulicPiston(headGroup, [-0.24, -0.26, 0.14], [0.14, -0.02, 0.14], 0.042, 0.022, innerFrameMat, chromeMat, goldServoMat);

    // 彫刻的頭蓋・マズル・可動風下顎
    const skull = new THREE.Mesh(
      makeBeveledPlate(
        [
          [-0.24, -0.14],
          [0.44, -0.08],
          [0.86, -0.06],
          [0.82, 0.08],
          [0.36, 0.24],
          [-0.22, 0.22],
        ],
        0.44,
        0.028,
      ),
      primaryArmorMat,
    );
    skull.position.set(0.16, 0.08, 0);
    const browCrown = new THREE.Mesh(makeRoundedBox(0.56, 0.12, 0.46, 0.025), secondaryArmorMat);
    browCrown.position.set(0.32, 0.28, 0);
    browCrown.rotation.z = -0.14;
    const jaw = new THREE.Mesh(
      makeBeveledPlate(
        [
          [-0.08, -0.1],
          [0.54, -0.06],
          [0.58, 0.03],
          [-0.04, 0.04],
        ],
        0.3,
        0.02,
      ),
      innerFrameMat,
    );
    jaw.position.set(0.36, -0.08, 0);
    jaw.rotation.z = 0.08;
    const fangGlow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.24), hdrEmissiveMat);
    fangGlow.position.set(0.76, -0.02, 0);
    headGroup.add(neckCore, skull, browCrown, jaw, fangGlow);

    for (const side of [-1, 1]) {
      // 鋭いプレデター発光アイ＋頬アーマー＋掃掠センサ耳
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.075, 0.06), hdrEmissiveMat);
      eye.position.set(0.56, 0.16, side * 0.23);
      eye.rotation.y = side * -0.26;
      eye.rotation.z = -0.12;
      const cheek = new THREE.Mesh(makeRoundedBox(0.36, 0.14, 0.09, 0.02), secondaryArmorMat);
      cheek.position.set(0.26, 0.02, side * 0.27);
      cheek.rotation.y = side * -0.2;
      const ear = new THREE.Mesh(
        makeBeveledPlate(
          [
            [-0.14, 0],
            [0.12, 0],
            [-0.18, 0.46],
          ],
          0.06,
          0.015,
        ),
        primaryArmorMat,
      );
      ear.position.set(0.08, 0.34, side * 0.22);
      ear.rotation.x = side * 0.26;
      const earInner = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.03), hdrEmissiveMat);
      earInner.position.set(0.05, 0.48, side * 0.24);
      earInner.rotation.z = 0.45;
      earInner.rotation.x = side * 0.26;
      headGroup.add(eye, cheek, ear, earInner);
    }
    bodyGroup.add(headGroup);

    // 4本逆関節・露出油圧ピストン付き獣脚
    const legSpecs: [number, number, number][] = [
      [0.64, -0.58, 0],
      [0.64, 0.58, Math.PI],
      [-0.96, -0.56, Math.PI],
      [-0.96, 0.56, 0],
    ];
    for (const [lx, lz, phase] of legSpecs) {
      const side = Math.sign(lz);
      const legPivot = new THREE.Group();
      legPivot.position.set(lx, 0.04, lz);
      addServoJointDrum(legPivot, 0, 0, 0, 0.22, 0.24, 'z', innerFrameMat, goldServoMat);

      const shoulderCap = new THREE.Mesh(
        makeBeveledPlate(
          [
            [-0.22, -0.34],
            [0.24, -0.28],
            [0.2, 0.24],
            [-0.24, 0.2],
          ],
          0.22,
          0.028,
        ),
        secondaryArmorMat,
      );
      shoulderCap.position.set(lx > 0 ? -0.06 : -0.12, -0.18, side * 0.06);
      shoulderCap.rotation.z = lx > 0 ? -0.24 : -0.38;

      const kneeX = lx > 0 ? -0.24 : -0.34;
      addServoJointDrum(legPivot, kneeX, -0.62, 0, 0.14, 0.2, 'z', innerFrameMat, goldServoMat);
      // 上腕〜膝 露出クローム油圧ピストン
      addHydraulicPiston(
        legPivot,
        [lx > 0 ? 0.12 : 0.06, -0.06, side * 0.04],
        [kneeX + 0.08, -0.58, side * 0.04],
        0.048,
        0.026,
        innerFrameMat,
        chromeMat,
        goldServoMat,
      );

      const shin = new THREE.Mesh(
        makeBeveledPlate(
          [
            [-0.1, -0.36],
            [0.12, -0.34],
            [0.14, 0.34],
            [-0.08, 0.32],
          ],
          0.18,
          0.024,
        ),
        primaryArmorMat,
      );
      shin.position.set(kneeX + 0.18, -0.92, 0);
      shin.rotation.z = 0.34;
      addHydraulicPiston(
        legPivot,
        [kneeX - 0.08, -0.64, 0],
        [kneeX + 0.26, -1.16, 0],
        0.04,
        0.022,
        innerFrameMat,
        chromeMat,
        goldServoMat,
      );

      const paw = new THREE.Mesh(makeRoundedBox(0.46, 0.16, 0.26, 0.03), secondaryArmorMat);
      paw.position.set(kneeX + 0.38, -1.24, 0);
      for (const cz of [-0.07, 0.07]) {
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.24, 5), chromeMat);
        claw.rotation.z = -Math.PI / 2 - 0.22;
        claw.position.set(kneeX + 0.64, -1.28, cz);
        legPivot.add(claw);
      }
      legPivot.add(shoulderCap, shin, paw);
      bodyGroup.add(legPivot);
      registerLimb(legPivot, 'quadLeg', phase);
    }

    // 4節多関節ブレードテイル（発光エッジ付き）
    const tailPivot = new THREE.Group();
    tailPivot.position.set(-1.32, 0.22, 0);
    for (let s = 0; s < 4; s++) {
      const seg = new THREE.Mesh(
        makeRoundedBox(0.42 - s * 0.04, 0.15 - s * 0.02, 0.16 - s * 0.02, 0.025),
        s % 2 === 0 ? primaryArmorMat : innerFrameMat,
      );
      seg.position.set(-0.22 - s * 0.38, 0.05 + s * 0.08, 0);
      seg.rotation.z = -0.2 - s * 0.05;
      tailPivot.add(seg);
    }
    const tailBlade = new THREE.Mesh(
      makeBeveledPlate(
        [
          [0, -0.05],
          [-0.48, 0.0],
          [-0.12, 0.12],
        ],
        0.04,
        0.01,
      ),
      hdrEmissiveMat,
    );
    tailBlade.position.set(-1.6, 0.34, 0);
    tailPivot.add(tailBlade);
    bodyGroup.add(tailPivot);
    registerLimb(tailPivot, 'tail', 0);

    mount = {
      singleWeaponPos: [0.16, 0.72, 0],
      twinWeaponPos: [0.06, 0.6, 0],
      backpackPos: [-0.58, 0.44, 0],
      sensorPos: [1.34, 0.88, 0],
      batteryPos: [-0.46, 0.38, 0],
      coolingPos: [-0.84, 0.48, 0],
      navPos: [0.32, 0.46, 0.72],
      baseHoverY: 1.54,
    };
  } else if (loadout.frameId === 'insect_mantis') {
    // -----------------------------------------------------------------------
    // 🦗 虫型・六脚甲殻＆玉虫色透過翅メカ [INSECT]
    // -----------------------------------------------------------------------
    const iridescentChitinMat = makePhysicalMat(isPlayer ? 0x0e5a6d : 0x731938, {
      roughness: 0.16,
      metalness: 0.72,
      clearcoat: 0.96,
      clearcoatRoughness: 0.08,
      iridescence: 1.0,
      iridescenceIOR: 1.48,
      texSet: textures.carbonWeave,
      normalScale: 0.65,
      envMapIntensity: 1.9,
    });
    const wingMembraneMat = makePhysicalMat(isPlayer ? 0x7dd3fc : 0xfda4af, {
      map: textures.insectWing,
      emissive: accentHex,
      emissiveIntensity: 0.85,
      roughness: 0.1,
      metalness: 0.18,
      clearcoat: 1.0,
      iridescence: 1.0,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    bodyMaterials.push(iridescentChitinMat);

    // 旋盤成形（Lathe）ソラックス外骨格＋胸部装甲カバー
    const thoraxPts = [
      new THREE.Vector2(0.01, -0.82),
      new THREE.Vector2(0.42, -0.58),
      new THREE.Vector2(0.64, -0.08),
      new THREE.Vector2(0.58, 0.44),
      new THREE.Vector2(0.32, 0.76),
      new THREE.Vector2(0.01, 0.84),
    ];
    const thoraxGeo = new THREE.LatheGeometry(thoraxPts, 20);
    thoraxGeo.rotateZ(-Math.PI / 2);
    thoraxGeo.scale(1.05, 0.84, 1.0);
    const thorax = new THREE.Mesh(thoraxGeo, iridescentChitinMat);
    thorax.position.set(0.16, 0.16, 0);

    const dorsalCarapace = new THREE.Mesh(
      makeBeveledPlate(
        [
          [-0.52, -0.06],
          [0.54, -0.04],
          [0.4, 0.24],
          [-0.42, 0.22],
        ],
        0.64,
        0.032,
      ),
      primaryArmorMat,
    );
    dorsalCarapace.position.set(0.22, 0.44, 0);
    bodyGroup.add(thorax, dorsalCarapace);

    // 多節キチン腹部（発光エネルギーリング＋旋盤テーパー外殻＋クローム尾針）
    const abdSpecs: [number, number, number][] = [
      [-0.64, 0.1, 0.46],
      [-1.04, 0.0, 0.42],
      [-1.42, -0.12, 0.35],
      [-1.76, -0.24, 0.26],
      [-2.04, -0.34, 0.17],
    ];
    abdSpecs.forEach(([ax, ay, rad], idx) => {
      const seg = new THREE.Mesh(
        new THREE.SphereGeometry(rad, 16, 12),
        idx % 2 === 0 ? iridescentChitinMat : innerFrameMat,
      );
      seg.scale.set(1.22, 0.82, 0.96);
      seg.position.set(ax, ay, 0);
      const glowRing = new THREE.Mesh(
        new THREE.TorusGeometry(rad * 0.86, 0.034, 8, 22),
        idx % 2 === 0 ? hdrEmissiveMat : goldServoMat,
      );
      glowRing.rotation.y = Math.PI / 2;
      glowRing.position.set(ax + 0.12, ay + 0.02, 0);
      bodyGroup.add(seg, glowRing);
    });
    const stinger = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.56, 10), chromeMat);
    stinger.rotation.z = Math.PI / 2 + 0.26;
    stinger.position.set(-2.34, -0.44, 0);
    bodyGroup.add(stinger);

    // 複眼カマキリ／スズメバチヘッド＋クローム大顎＋可動2節触角
    const headGroup = new THREE.Group();
    headGroup.position.set(1.18, 0.2, 0);
    const headShell = new THREE.Mesh(
      makeBeveledPlate(
        [
          [-0.24, -0.24],
          [0.36, -0.18],
          [0.44, 0.1],
          [0.14, 0.28],
          [-0.26, 0.22],
        ],
        0.52,
        0.03,
      ),
      iridescentChitinMat,
    );
    const browJewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), hdrEmissiveMat);
    browJewel.position.set(0.32, 0.18, 0);
    headGroup.add(headShell, browJewel);

    for (const side of [-1, 1]) {
      const eyeSocket = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), innerFrameMat);
      eyeSocket.scale.set(1.05, 1.24, 0.86);
      eyeSocket.position.set(0.06, 0.04, side * 0.27);
      const compEye = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 12), hdrEmissiveMat);
      compEye.scale.set(1.1, 1.22, 0.82);
      compEye.position.set(0.12, 0.05, side * 0.31);
      const mandible = new THREE.Mesh(
        makeBeveledPlate(
          [
            [0, 0],
            [0.38, -0.04],
            [0.24, -0.16],
            [-0.04, -0.1],
          ],
          0.06,
          0.014,
        ),
        chromeMat,
      );
      mandible.position.set(0.26, -0.16, side * 0.16);
      mandible.rotation.y = side * 0.34;

      const antPivot = new THREE.Group();
      antPivot.position.set(0.16, 0.24, side * 0.14);
      const antCurve = makePowerCable(
        [
          [0, 0, 0],
          [0.24, 0.24, side * 0.14],
          [0.54, 0.32, side * 0.28],
        ],
        0.022,
        chromeMat,
      );
      const antTip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), hdrEmissiveMat);
      antTip.position.set(0.54, 0.32, side * 0.28);
      antPivot.add(antCurve, antTip);
      headGroup.add(eyeSocket, compEye, mandible, antPivot);
      registerLimb(antPivot, 'antenna', side > 0 ? 0 : Math.PI);
    }
    bodyGroup.add(headGroup);

    // 6本高精細節足（3対・関節サーボ＆鎌状脛節）
    const legPairs: [number, number, number][] = [
      [0.54, 0.42, 0],
      [0.12, 0.0, Math.PI],
      [-0.32, -0.44, 0],
    ];
    for (const [lx, yawOff, basePhase] of legPairs) {
      for (const side of [-1, 1]) {
        const legPivot = new THREE.Group();
        legPivot.position.set(lx, -0.06, side * 0.44);
        legPivot.rotation.y = side * yawOff;
        addServoJointDrum(legPivot, 0, 0, 0, 0.11, 0.16, 'x', innerFrameMat, goldServoMat);
        const femur = new THREE.Mesh(makeRoundedBox(0.12, 0.14, 0.76, 0.03), iridescentChitinMat);
        femur.position.set(0, 0.16, side * 0.34);
        femur.rotation.x = side * -0.42;
        const knee = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), goldServoMat);
        knee.position.set(0, 0.32, side * 0.68);
        const tibia = new THREE.Mesh(new THREE.ConeGeometry(0.072, 1.24, 6), primaryArmorMat);
        tibia.rotation.x = Math.PI + side * 0.26;
        tibia.position.set(0, -0.26, side * 0.86);
        const kneeGlow = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.02, 6, 12), hdrEmissiveMat);
        kneeGlow.position.set(0, 0.32, side * 0.68);
        legPivot.add(femur, knee, tibia, kneeGlow);
        bodyGroup.add(legPivot);
        registerLimb(legPivot, 'insectLeg', basePhase + (side > 0 ? Math.PI : 0));
      }
    }

    // 2対の六角翅脈・玉虫色透過サイバー翅（エアフォイル形状！）
    const foreWingGeo = makeBeveledPlate(
      [
        [0, 0],
        [-0.3, 0.62],
        [-1.48, 0.72],
        [-1.88, 0.32],
        [-1.18, -0.04],
      ],
      0.018,
      0.004,
    );
    foreWingGeo.rotateX(Math.PI / 2);
    const hindWingGeo = makeBeveledPlate(
      [
        [0, 0],
        [-0.22, 0.44],
        [-1.12, 0.5],
        [-1.38, 0.18],
        [-0.82, -0.02],
      ],
      0.016,
      0.004,
    );
    hindWingGeo.rotateX(Math.PI / 2);

    for (const side of [-1, 1]) {
      const foreWing = new THREE.Group();
      foreWing.position.set(0.28, 0.5, side * 0.22);
      const pane1 = new THREE.Mesh(foreWingGeo, wingMembraneMat);
      if (side < 0) pane1.scale.z = -1;
      pane1.rotation.y = side * -0.22;
      pane1.userData.noShadow = true;
      const spar1 = new THREE.Mesh(makeRoundedBox(1.52, 0.045, 0.06, 0.015), carbonMat);
      spar1.position.set(-0.68, 0.02, side * 0.44);
      spar1.rotation.y = side * -0.58;
      foreWing.add(pane1, spar1);
      bodyGroup.add(foreWing);
      registerLimb(foreWing, side < 0 ? 'insectWingL' : 'insectWingR', 0);

      const hindWing = new THREE.Group();
      hindWing.position.set(-0.08, 0.44, side * 0.22);
      const pane2 = new THREE.Mesh(hindWingGeo, wingMembraneMat);
      if (side < 0) pane2.scale.z = -1;
      pane2.rotation.y = side * -0.14;
      pane2.userData.noShadow = true;
      hindWing.add(pane2);
      bodyGroup.add(hindWing);
      registerLimb(hindWing, side < 0 ? 'insectWingL' : 'insectWingR', 1.15);
    }

    mount = {
      singleWeaponPos: [0.28, 0.62, 0],
      twinWeaponPos: [0.16, 0.56, 0],
      backpackPos: [-0.56, 0.36, 0],
      sensorPos: [1.18, 0.56, 0],
      batteryPos: [-0.58, 0.32, 0],
      coolingPos: [-0.86, 0.34, 0],
      navPos: [0.36, 0.5, 0.62],
      baseHoverY: 1.56,
    };
  } else if (loadout.frameId === 'cfrp_light') {
    // -----------------------------------------------------------------------
    // 🦅 鳥型・高速ラプター／ファルコンメカ [AVIAN]
    // -----------------------------------------------------------------------
    const bodyPts = [
      new THREE.Vector2(0.01, -1.2),
      new THREE.Vector2(0.32, -0.78),
      new THREE.Vector2(0.58, -0.05),
      new THREE.Vector2(0.54, 0.62),
      new THREE.Vector2(0.28, 1.08),
      new THREE.Vector2(0.01, 1.24),
    ];
    const birdBodyGeo = new THREE.LatheGeometry(bodyPts, 20);
    birdBodyGeo.rotateZ(-Math.PI / 2);
    birdBodyGeo.scale(1.06, 0.74, 0.92);
    const keel = new THREE.Mesh(birdBodyGeo, carbonMat);
    keel.position.set(0.14, 0.08, 0);

    const breastPlate = new THREE.Mesh(
      makeBeveledPlate(
        [
          [-0.62, -0.12],
          [0.72, -0.08],
          [0.54, 0.24],
          [-0.58, 0.2],
        ],
        0.64,
        0.032,
      ),
      primaryArmorMat,
    );
    breastPlate.position.set(0.22, 0.34, 0);
    bodyGroup.add(keel, breastPlate);

    // 猛禽嘴ヘッド（面取りヘルメット＋鋭利クローム鉤嘴＋ヘッドクレスト）
    const headGroup = new THREE.Group();
    headGroup.position.set(1.22, 0.4, 0);
    const skull = new THREE.Mesh(
      makeBeveledPlate(
        [
          [-0.28, -0.16],
          [0.34, -0.14],
          [0.44, 0.08],
          [0.18, 0.24],
          [-0.32, 0.2],
        ],
        0.38,
        0.025,
      ),
      primaryArmorMat,
    );
    const beak = new THREE.Mesh(
      makeBeveledPlate(
        [
          [0, 0.14],
          [0.64, 0.02],
          [0.48, -0.18],
          [0, -0.1],
        ],
        0.16,
        0.018,
      ),
      goldServoMat,
    );
    beak.position.set(0.32, -0.02, 0);
    const crest = new THREE.Mesh(
      makeBeveledPlate(
        [
          [-0.48, 0.04],
          [0.18, 0.0],
          [-0.24, 0.28],
        ],
        0.08,
        0.015,
      ),
      secondaryArmorMat,
    );
    crest.position.set(-0.08, 0.2, 0);
    headGroup.add(skull, beak, crest);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.05), hdrEmissiveMat);
      eye.position.set(0.22, 0.06, side * 0.21);
      eye.rotation.y = side * -0.18;
      headGroup.add(eye);
    }
    bodyGroup.add(headGroup);

    // 可動CFRPエアフォイル機械羽翼（5段スウェプトブレードフェザー＋前縁発光ライン）
    const featherGeo = makeBeveledPlate(
      [
        [0, 0],
        [-0.95, 0.06],
        [-1.18, -0.08],
        [-0.28, -0.18],
      ],
      0.04,
      0.01,
    );
    featherGeo.rotateX(Math.PI / 2);

    for (const side of [-1, 1]) {
      const wingPivot = new THREE.Group();
      wingPivot.position.set(0.24, 0.24, side * 0.42);
      addServoJointDrum(wingPivot, 0, 0, 0, 0.15, 0.2, 'x', innerFrameMat, goldServoMat);
      const mainSpar = new THREE.Mesh(makeRoundedBox(0.26, 0.12, 1.72, 0.03), primaryArmorMat);
      mainSpar.position.set(-0.18, 0.04, side * 0.8);
      mainSpar.rotation.y = side * -0.34;
      const glowEdge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 1.66), hdrEmissiveMat);
      glowEdge.position.set(-0.04, 0.05, side * 0.84);
      glowEdge.rotation.y = side * -0.34;
      wingPivot.add(mainSpar, glowEdge);

      for (let f = 0; f < 5; f++) {
        const blade = new THREE.Mesh(featherGeo, f % 2 === 0 ? carbonMat : secondaryArmorMat);
        const s = 1.08 - f * 0.11;
        blade.scale.set(s, 1, side * (0.95 + f * 0.06));
        blade.position.set(-0.2 - f * 0.15, 0.03 - f * 0.015, side * (0.44 + f * 0.31));
        blade.rotation.y = side * (-0.28 - f * 0.06);
        wingPivot.add(blade);
      }
      bodyGroup.add(wingPivot);
      registerLimb(wingPivot, side < 0 ? 'avianWingL' : 'avianWingR', 0);

      // V字尾羽＋格納タロン脚
      const tailBlade = new THREE.Mesh(featherGeo, carbonMat);
      tailBlade.scale.set(0.95, 1, side * 1.15);
      tailBlade.position.set(-1.12, 0.2, side * 0.18);
      tailBlade.rotation.x = side * 0.4;
      const leg = new THREE.Mesh(makeRoundedBox(0.64, 0.14, 0.14, 0.03), innerFrameMat);
      leg.position.set(-0.34, -0.44, side * 0.28);
      leg.rotation.z = 0.28;
      for (const tc of [-0.06, 0.06]) {
        const talon = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.26, 5), chromeMat);
        talon.rotation.z = -Math.PI / 2 - 0.55;
        talon.position.set(-0.02, -0.56, side * 0.28 + tc);
        bodyGroup.add(talon);
      }
      bodyGroup.add(tailBlade, leg);
    }

    mount = {
      singleWeaponPos: [0.36, -0.24, 0],
      twinWeaponPos: [0.1, 0.48, 0],
      backpackPos: [-0.72, 0.28, 0],
      sensorPos: [0.92, 0.56, 0],
      batteryPos: [-0.36, 0.38, 0],
      coolingPos: [-0.68, 0.4, 0],
      navPos: [0.22, 0.34, 1.48],
      baseHoverY: 1.64,
    };
  } else if (loadout.frameId === 'sic_heavy') {
    // -----------------------------------------------------------------------
    // 🪲 甲虫型・SiC重装カブト要塞メカ [BEETLE-HEAVY]
    // -----------------------------------------------------------------------
    const domePts = [
      new THREE.Vector2(0.01, 0.88),
      new THREE.Vector2(0.55, 0.84),
      new THREE.Vector2(1.06, 0.56),
      new THREE.Vector2(1.36, 0.1),
      new THREE.Vector2(1.22, -0.24),
      new THREE.Vector2(0.01, -0.28),
    ];
    const shellGeo = new THREE.LatheGeometry(domePts, 24);
    shellGeo.scale(1.18, 0.88, 1.06);
    const carapace = new THREE.Mesh(shellGeo, secondaryArmorMat);
    carapace.position.set(-0.1, 0.14, 0);
    const centerRidge = new THREE.Mesh(makeRoundedBox(2.4, 0.14, 0.24, 0.04), primaryArmorMat);
    centerRidge.position.set(-0.14, 0.82, 0);
    const ridgeGlow = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.06, 0.08), hdrEmissiveMat);
    ridgeGlow.position.set(-0.14, 0.88, 0);
    bodyGroup.add(carapace, centerRidge, ridgeGlow);

    // 左右分割翅鞘アーマー＋側面放熱ルーバー
    for (const side of [-1, 1]) {
      const elytra = new THREE.Mesh(
        makeBeveledPlate(
          [
            [-1.08, -0.22],
            [0.98, -0.18],
            [0.86, 0.32],
            [-0.94, 0.28],
          ],
          0.42,
          0.045,
        ),
        primaryArmorMat,
      );
      elytra.position.set(-0.14, 0.28, side * 1.12);
      elytra.rotation.x = side * -0.34;
      const bumper = new THREE.Mesh(makeRoundedBox(2.08, 0.16, 0.18, 0.03), chromeMat);
      bumper.position.set(-0.14, -0.02, side * 1.44);
      bodyGroup.add(elytra, bumper);
      addVentLouvers(bodyGroup, 0.52, 0.24, side * 1.32, 3, 0.18, 0.34, 0.14, innerFrameMat, amberGlowMat);
    }

    // 重装カブトヘッド＋湾曲三日月チタン巨大頭角
    const headShield = new THREE.Mesh(makeRoundedBox(0.76, 0.58, 1.24, 0.07), primaryArmorMat);
    headShield.position.set(1.26, 0.06, 0);
    headShield.rotation.z = 0.16;
    const visorRecess = new THREE.Mesh(makeRoundedBox(0.28, 0.22, 1.02, 0.03), innerFrameMat);
    visorRecess.position.set(1.58, 0.18, 0);
    const visorGlow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.92), hdrEmissiveMat);
    visorGlow.position.set(1.68, 0.18, 0);

    // 曲線スカルプト巨大カブトムシ頭角（ExtrudeGeometry）
    const hornGeo = makeBeveledPlate(
      [
        [0, 0],
        [0.44, 0.06],
        [0.82, 0.36],
        [1.02, 0.86],
        [0.84, 0.96],
        [0.64, 0.56],
        [0.32, 0.28],
        [-0.08, 0.22],
      ],
      0.18,
      0.03,
    );
    const mainHorn = new THREE.Mesh(hornGeo, chromeMat);
    mainHorn.position.set(1.42, 0.2, 0);
    const hornEdge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.24), goldServoMat);
    hornEdge.position.set(2.04, 0.72, 0);
    hornEdge.rotation.z = -0.35;
    const lowerHorn = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.54, 6), goldServoMat);
    lowerHorn.rotation.z = -Math.PI / 2 + 0.36;
    lowerHorn.position.set(1.86, -0.06, 0);
    bodyGroup.add(headShield, visorRecess, visorGlow, mainHorn, hornEdge, lowerHorn);

    // 4本重油圧カニ／カブト脚（二重クローム油圧ピストン＋重装甲バンカーフット）
    const heavyLegs: [number, number, number][] = [
      [0.66, -1.16, 0],
      [0.66, 1.16, Math.PI],
      [-0.74, -1.2, Math.PI],
      [-0.74, 1.2, 0],
    ];
    for (const [lx, lz, phase] of heavyLegs) {
      const side = Math.sign(lz);
      const legPivot = new THREE.Group();
      legPivot.position.set(lx, -0.14, lz);
      addServoJointDrum(legPivot, 0, 0, 0, 0.26, 0.34, 'x', innerFrameMat, goldServoMat);

      const femur = new THREE.Mesh(makeRoundedBox(0.38, 0.36, 0.68, 0.05), primaryArmorMat);
      femur.position.set(0, -0.06, side * 0.34);
      femur.rotation.x = side * -0.34;
      addHydraulicPiston(
        legPivot,
        [0.16, 0.12, side * 0.12],
        [0.16, -0.52, side * 0.58],
        0.075,
        0.042,
        innerFrameMat,
        chromeMat,
        goldServoMat,
      );
      const legCol = new THREE.Mesh(makeRoundedBox(0.38, 0.84, 0.38, 0.05), secondaryArmorMat);
      legCol.position.set(0, -0.58, side * 0.68);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 0.22, 8), innerFrameMat);
      foot.position.set(0, -1.04, side * 0.7);
      legPivot.add(femur, legCol, foot);
      bodyGroup.add(legPivot);
      registerLimb(legPivot, 'heavyLeg', phase);
    }

    mount = {
      singleWeaponPos: [0.32, 0.94, 0],
      twinWeaponPos: [0.14, 0.9, 0],
      backpackPos: [-1.06, 0.38, 0],
      sensorPos: [0.85, 0.94, 0],
      batteryPos: [-0.68, 0.68, 0],
      coolingPos: [-1.06, 0.68, 0],
      navPos: [0.35, 0.58, 1.42],
      baseHoverY: 1.48,
    };
  } else if (loadout.frameId === 'stealth_comp') {
    // -----------------------------------------------------------------------
    // 🦇 蝠翼型・ステルス奇襲コウモリ／エイメカ [BAT-STEALTH]
    // -----------------------------------------------------------------------
    const stealthMat = makePhysicalMat(isPlayer ? 0x152233 : 0x3b1322, {
      roughness: 0.42,
      metalness: 0.52,
      clearcoat: 0.55,
      clearcoatRoughness: 0.28,
      texSet: textures.carbonWeave,
      normalScale: 0.75,
      envMapIntensity: 1.4,
    });
    bodyMaterials.push(stealthMat);

    const fuselage = new THREE.Mesh(
      makeBeveledPlate(
        [
          [-1.12, -0.14],
          [0.92, -0.16],
          [1.68, 0.02],
          [0.86, 0.22],
          [-1.08, 0.16],
        ],
        0.64,
        0.032,
      ),
      stealthMat,
    );
    const dorsalChine = new THREE.Mesh(makeRoundedBox(1.52, 0.12, 0.34, 0.025), secondaryArmorMat);
    dorsalChine.position.set(0.08, 0.22, 0);
    bodyGroup.add(fuselage, dorsalChine);

    for (const side of [-1, 1]) {
      const batEar = new THREE.Mesh(
        makeBeveledPlate(
          [
            [-0.14, 0],
            [0.16, 0],
            [0.02, 0.6],
          ],
          0.07,
          0.015,
        ),
        carbonMat,
      );
      batEar.position.set(0.92, 0.24, side * 0.24);
      batEar.rotation.x = side * 0.28;
      const earSensor = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.025), hdrEmissiveMat);
      earSensor.position.set(0.96, 0.46, side * 0.28);
      earSensor.rotation.x = side * 0.28;
      const eyeSlit = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.065, 0.055), hdrEmissiveMat);
      eyeSlit.position.set(1.26, 0.12, side * 0.22);
      eyeSlit.rotation.y = side * -0.28;
      bodyGroup.add(batEar, earSensor, eyeSlit);
    }

    // 鋸歯状ファセット蝠翼（骨桁＋暗色ステルス翼膜＋発光回路ライン）
    const batWingGeo = makeBeveledPlate(
      [
        [0.42, 0.0],
        [0.12, 1.08],
        [-0.78, 1.88],
        [-0.86, 1.18],
        [-0.48, 1.02],
        [-1.04, 0.56],
        [-0.74, 0.0],
      ],
      0.04,
      0.012,
    );
    batWingGeo.rotateX(Math.PI / 2);

    for (const side of [-1, 1]) {
      const wingPivot = new THREE.Group();
      wingPivot.position.set(0.28, 0.06, side * 0.34);
      const membrane = new THREE.Mesh(batWingGeo, stealthMat);
      if (side < 0) membrane.scale.z = -1;
      const leadingBone = makePowerCable(
        [
          [0.34, 0.04, 0],
          [0.14, 0.08, side * 0.96],
          [-0.72, 0.04, side * 1.82],
        ],
        0.048,
        innerFrameMat,
      );
      const glowVein = makePowerCable(
        [
          [0.1, 0.05, side * 0.18],
          [-0.08, 0.06, side * 0.98],
          [-0.68, 0.04, side * 1.66],
        ],
        0.022,
        hdrEmissiveMat,
      );
      wingPivot.add(membrane, leadingBone, glowVein);
      bodyGroup.add(wingPivot);
      registerLimb(wingPivot, side < 0 ? 'batWingL' : 'batWingR', 0);

      const tailFork = new THREE.Mesh(makeRoundedBox(0.84, 0.06, 0.22, 0.015), stealthMat);
      tailFork.position.set(-1.32, 0.04, side * 0.28);
      tailFork.rotation.y = side * -0.38;
      bodyGroup.add(tailFork);
    }

    mount = {
      singleWeaponPos: [0.42, -0.2, 0],
      twinWeaponPos: [0.14, 0.28, 0],
      backpackPos: [-0.78, 0.16, 0],
      sensorPos: [0.82, 0.38, 0],
      batteryPos: [-0.36, 0.24, 0],
      coolingPos: [-0.74, 0.24, 0],
      navPos: [0.1, 0.18, 1.54],
      baseHoverY: 1.56,
    };
  } else if (loadout.frameId === 'gyro_frame') {
    // -----------------------------------------------------------------------
    // 🕷 蜘蛛型・6脚ジャイロ砲台メカ [ARACHNID] — タチコマ／AC四脚＋CMG砲台
    // -----------------------------------------------------------------------
    const turretPts = [
      new THREE.Vector2(0.01, 0.78),
      new THREE.Vector2(0.62, 0.72),
      new THREE.Vector2(0.98, 0.42),
      new THREE.Vector2(1.08, -0.18),
      new THREE.Vector2(0.82, -0.44),
      new THREE.Vector2(0.01, -0.46),
    ];
    const turretPod = new THREE.Mesh(new THREE.LatheGeometry(turretPts, 24), primaryArmorMat);
    const collarRing = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.09, 10, 28), secondaryArmorMat);
    collarRing.rotation.x = Math.PI / 2;
    collarRing.position.y = -0.02;
    const outerGyro = new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.1, 12, 36), chromeMat);
    outerGyro.rotation.x = Math.PI / 2;
    const innerGimbal = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.055, 10, 32), hdrEmissiveMat);
    innerGimbal.rotation.x = Math.PI / 2;
    innerGimbal.position.y = 0.2;
    rotorMeshes.push(innerGimbal);
    bodyGroup.add(turretPod, collarRing, outerGyro, innerGimbal);

    // 多眼スパイダー光学クラスター（大1＋中2＋小2＝5眼！）＋前方触肢
    const faceHousing = new THREE.Mesh(makeRoundedBox(0.52, 0.48, 0.92, 0.06), innerFrameMat);
    faceHousing.position.set(0.92, 0.08, 0);
    const mainLensRing = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.035, 8, 18), goldServoMat);
    mainLensRing.rotation.y = Math.PI / 2;
    mainLensRing.position.set(1.18, 0.14, 0);
    const mainEye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), hdrEmissiveMat);
    mainEye.position.set(1.16, 0.14, 0);
    bodyGroup.add(faceHousing, mainLensRing, mainEye);
    for (const side of [-1, 1]) {
      const eyeMid = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), hdrEmissiveMat);
      eyeMid.position.set(1.14, 0.16, side * 0.28);
      const eyeLow = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), amberGlowMat);
      eyeLow.position.set(1.15, -0.02, side * 0.2);
      const palp = new THREE.Mesh(makeRoundedBox(0.46, 0.11, 0.11, 0.025), primaryArmorMat);
      palp.position.set(1.26, -0.16, side * 0.26);
      palp.rotation.y = side * -0.24;
      bodyGroup.add(eyeMid, eyeLow, palp);
    }

    // 6本高関節シザー・クモ脚（露出クローム油圧ピストン＋面取り装甲脛＋スパイク足）
    const spiderAngles = [0.62, 1.54, 2.42];
    spiderAngles.forEach((ang, idx) => {
      for (const side of [-1, 1]) {
        const legPivot = new THREE.Group();
        const theta = side * ang;
        legPivot.position.set(Math.cos(theta) * 0.98, -0.06, Math.sin(theta) * 0.98);
        legPivot.rotation.y = -theta + Math.PI / 2;

        addServoJointDrum(legPivot, 0, 0, 0, 0.15, 0.22, 'x', innerFrameMat, goldServoMat);
        const upperArm = new THREE.Mesh(makeRoundedBox(0.18, 0.88, 0.2, 0.035), secondaryArmorMat);
        upperArm.position.set(0, 0.34, 0.34);
        upperArm.rotation.x = 0.72;
        addServoJointDrum(legPivot, 0, 0.66, 0.66, 0.15, 0.26, 'x', innerFrameMat, goldServoMat);

        addHydraulicPiston(
          legPivot,
          [0, 0.18, 0.12],
          [0, 0.56, 0.58],
          0.045,
          0.024,
          innerFrameMat,
          chromeMat,
          goldServoMat,
        );

        const lowerBlade = new THREE.Mesh(
          makeBeveledPlate(
            [
              [-0.14, 0.84],
              [0.14, 0.84],
              [0.1, -0.2],
              [0.0, -0.92],
              [-0.1, -0.2],
            ],
            0.16,
            0.024,
          ),
          primaryArmorMat,
        );
        lowerBlade.rotation.y = Math.PI / 2;
        lowerBlade.rotation.x = -0.22;
        lowerBlade.position.set(0, -0.14, 0.86);
        const legPipe = makePowerCable(
          [
            [0, 0.02, 0.08],
            [0, 0.76, 0.68],
            [0, 0.22, 0.88],
          ],
          0.028,
          cableMat,
        );
        legPivot.add(upperArm, lowerBlade, legPipe);
        bodyGroup.add(legPivot);
        registerLimb(legPivot, 'spiderLeg', (idx + (side > 0 ? 1 : 0)) * Math.PI);
      }
    });

    mount = {
      singleWeaponPos: [0.36, 0.82, 0],
      twinWeaponPos: [0.16, 0.8, 0],
      backpackPos: [-0.98, 0.34, 0],
      sensorPos: [0.14, 0.96, 0],
      batteryPos: [-0.58, 0.62, 0],
      coolingPos: [-0.9, 0.58, 0],
      navPos: [0.3, 0.46, 1.38],
      baseHoverY: 1.56,
    };
  } else if (loadout.frameId === 'orbital_ti') {
    // -----------------------------------------------------------------------
    // 🪽 機神型・軌道チタン人型メカ [ORBITAL-MECH] — フラッグシップ・セラフィム機
    // -----------------------------------------------------------------------
    const pearlTiMat = makePhysicalMat(isPlayer ? 0xe6eff8 : 0xc46072, {
      roughness: 0.16,
      metalness: 0.72,
      clearcoat: 0.95,
      clearcoatRoughness: 0.08,
      texSet: textures.armorMetal,
      normalScale: 0.78,
      envMapIntensity: 1.9,
    });
    bodyMaterials.push(pearlTiMat);

    // 6層スカルプト胸部・襟装甲・発光リアクターコア
    const torsoCore = new THREE.Mesh(makeRoundedBox(0.84, 0.92, 0.96, 0.06), innerFrameMat);
    torsoCore.position.set(0, 0.42, 0);
    const chestArmor = new THREE.Mesh(
      makeBeveledPlate(
        [
          [-0.44, -0.34],
          [0.5, -0.26],
          [0.62, 0.12],
          [0.34, 0.44],
          [-0.44, 0.42],
        ],
        0.98,
        0.04,
      ),
      pearlTiMat,
    );
    chestArmor.position.set(0.06, 0.48, 0);
    const collar = new THREE.Mesh(makeRoundedBox(0.56, 0.22, 0.74, 0.03), secondaryArmorMat);
    collar.position.set(0.04, 0.94, 0);
    const coreFrame = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.045, 8, 6), goldServoMat);
    coreFrame.rotation.y = Math.PI / 2;
    coreFrame.position.set(0.68, 0.5, 0);
    const coreCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), hdrEmissiveMat);
    coreCrystal.position.set(0.66, 0.5, 0);

    const waist = new THREE.Mesh(makeRoundedBox(0.48, 0.36, 0.54, 0.04), innerFrameMat);
    waist.position.set(0, -0.14, 0);
    // 腹部左右油圧シリンダー
    addHydraulicPiston(bodyGroup, [0.14, 0.04, -0.26], [0.14, -0.38, -0.28], 0.045, 0.024, innerFrameMat, chromeMat, goldServoMat);
    addHydraulicPiston(bodyGroup, [0.14, 0.04, 0.26], [0.14, -0.38, 0.28], 0.045, 0.024, innerFrameMat, chromeMat, goldServoMat);

    const pelvis = new THREE.Mesh(makeRoundedBox(0.76, 0.34, 0.92, 0.05), pearlTiMat);
    pelvis.position.set(0, -0.44, 0);
    const frontSkirt = new THREE.Mesh(
      makeBeveledPlate(
        [
          [-0.14, -0.32],
          [0.14, -0.26],
          [0.12, 0.16],
          [-0.14, 0.18],
        ],
        0.74,
        0.025,
      ),
      secondaryArmorMat,
    );
    frontSkirt.position.set(0.38, -0.52, 0);
    frontSkirt.rotation.z = 0.22;
    bodyGroup.add(torsoCore, chestArmor, collar, coreFrame, coreCrystal, waist, pelvis, frontSkirt);

    for (const side of [-1, 1]) {
      addVentLouvers(bodyGroup, 0.56, 0.52, side * 0.32, 3, 0.14, 0.24, 0.2, innerFrameMat, amberGlowMat);
    }

    // 冠付きセラフィム・ヘッド（面取り兜＋ツイン発光アイ＋黄金Vブレード）
    const head = new THREE.Group();
    head.position.set(0.08, 1.26, 0);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.28, 12), innerFrameMat);
    neck.position.set(-0.02, -0.24, 0);
    const helm = new THREE.Mesh(
      makeBeveledPlate(
        [
          [-0.32, -0.18],
          [0.24, -0.18],
          [0.34, 0.04],
          [0.18, 0.26],
          [-0.32, 0.24],
        ],
        0.48,
        0.03,
      ),
      pearlTiMat,
    );
    const faceMask = new THREE.Mesh(makeRoundedBox(0.18, 0.16, 0.34, 0.02), secondaryArmorMat);
    faceMask.position.set(0.26, -0.1, 0);
    const visorEyes = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.095, 0.46), hdrEmissiveMat);
    visorEyes.position.set(0.24, 0.02, 0);
    const foreheadCam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.14), hdrEmissiveMat);
    foreheadCam.position.set(0.24, 0.24, 0);
    head.add(neck, helm, faceMask, visorEyes, foreheadCam);

    const vBladeGeo = makeBeveledPlate(
      [
        [0, 0],
        [0.08, 0.68],
        [-0.08, 0.78],
        [-0.1, 0.08],
      ],
      0.04,
      0.01,
    );
    for (const side of [-1, 1]) {
      const vFin = new THREE.Mesh(vBladeGeo, goldServoMat);
      vFin.position.set(0.28, 0.18, side * 0.04);
      vFin.rotation.x = side * 0.92;
      vFin.rotation.z = 0.24;
      head.add(vFin);
    }
    bodyGroup.add(head);

    // 多層ウィング肩アーマー＆可動腕＋六角エネルギーシールド
    for (const side of [-1, 1]) {
      const pauldron = new THREE.Mesh(
        makeBeveledPlate(
          [
            [-0.36, -0.18],
            [0.36, -0.18],
            [0.44, 0.2],
            [0.08, 0.34],
            [-0.4, 0.22],
          ],
          0.52,
          0.032,
        ),
        pearlTiMat,
      );
      pauldron.position.set(0, 0.78, side * 0.88);
      pauldron.rotation.x = side * -0.26;
      const trim = new THREE.Mesh(makeRoundedBox(0.76, 0.09, 0.56, 0.02), goldServoMat);
      trim.position.set(0, 0.98, side * 0.92);
      trim.rotation.x = side * -0.26;
      bodyGroup.add(pauldron, trim);

      const armPivot = new THREE.Group();
      armPivot.position.set(0.02, 0.54, side * 0.86);
      addServoJointDrum(armPivot, 0, 0, 0, 0.15, 0.22, 'z', innerFrameMat, goldServoMat);
      const upperArm = new THREE.Mesh(makeRoundedBox(0.28, 0.48, 0.28, 0.04), innerFrameMat);
      upperArm.position.set(0.04, -0.22, 0);
      addServoJointDrum(armPivot, 0.06, -0.42, 0, 0.13, 0.26, 'z', innerFrameMat, goldServoMat);
      const forearm = new THREE.Mesh(makeRoundedBox(0.68, 0.28, 0.32, 0.045), pearlTiMat);
      forearm.position.set(0.36, -0.28, 0);
      armPivot.add(upperArm, forearm);

      if (side < 0) {
        const shieldBase = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.56, 0.1, 6), pearlTiMat);
        shieldBase.rotation.x = Math.PI / 2;
        shieldBase.position.set(0.42, -0.24, -0.25);
        const shieldInner = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 6), secondaryArmorMat);
        shieldInner.rotation.x = Math.PI / 2;
        shieldInner.position.set(0.42, -0.24, -0.26);
        const shieldRim = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.042, 8, 6), hdrEmissiveMat);
        shieldRim.position.set(0.42, -0.24, -0.3);
        armPivot.add(shieldBase, shieldInner, shieldRim);
      }
      bodyGroup.add(armPivot);
      registerLimb(armPivot, side < 0 ? 'armL' : 'armR', 0);
    }

    // 軌道戦脚部（膝バーニアブレード＋露出ピストン＋分割ブーツ）
    for (const side of [-1, 1]) {
      const legPivot = new THREE.Group();
      legPivot.position.set(0, -0.56, side * 0.34);
      addServoJointDrum(legPivot, 0, 0, 0, 0.17, 0.28, 'z', innerFrameMat, goldServoMat);
      const thigh = new THREE.Mesh(makeRoundedBox(0.44, 0.62, 0.36, 0.05), pearlTiMat);
      thigh.position.set(0.04, -0.32, 0);
      addServoJointDrum(legPivot, 0.04, -0.62, 0, 0.15, 0.34, 'z', innerFrameMat, goldServoMat);
      const kneeFin = new THREE.Mesh(
        makeBeveledPlate(
          [
            [-0.1, -0.24],
            [0.24, -0.16],
            [0.32, 0.24],
            [-0.08, 0.14],
          ],
          0.26,
          0.025,
        ),
        goldServoMat,
      );
      kneeFin.position.set(0.24, -0.64, 0);
      const shin = new THREE.Mesh(
        makeBeveledPlate(
          [
            [-0.24, -0.44],
            [0.22, -0.4],
            [0.18, 0.36],
            [-0.28, 0.34],
          ],
          0.36,
          0.035,
        ),
        pearlTiMat,
      );
      shin.position.set(-0.04, -0.98, 0);
      shin.rotation.z = -0.14;
      addHydraulicPiston(legPivot, [-0.14, -0.62, 0], [-0.22, -1.28, 0], 0.05, 0.026, innerFrameMat, chromeMat, goldServoMat);
      const foot = new THREE.Mesh(makeRoundedBox(0.84, 0.22, 0.36, 0.04), secondaryArmorMat);
      foot.position.set(0.16, -1.46, 0);
      const heelVernier = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 8), hdrEmissiveMat);
      heelVernier.position.set(-0.18, -1.52, 0);
      legPivot.add(thigh, kneeFin, shin, foot, heelVernier);
      bodyGroup.add(legPivot);
      registerLimb(legPivot, side < 0 ? 'legL' : 'legR', 0);
    }

    // 4枚展開式 AMBAC セラフィム・ウィングバインダー（X字型面取り多層翼）
    const binderGeo = makeBeveledPlate(
      [
        [0, 0],
        [-0.28, 0.42],
        [-1.96, 0.56],
        [-2.24, 0.16],
        [-1.42, -0.14],
      ],
      0.065,
      0.018,
    );
    binderGeo.rotateX(Math.PI / 2);

    const binderSpecs: [AnimatedLimbKind, number, number, number][] = [
      ['binderUL', 0.74, -0.44, 0.54],
      ['binderUR', 0.74, 0.44, 0.54],
      ['binderLL', 0.16, -0.42, -0.44],
      ['binderLR', 0.16, 0.42, -0.44],
    ];
    for (const [kind, by, bz, rollSign] of binderSpecs) {
      const side = Math.sign(bz);
      const bPivot = new THREE.Group();
      bPivot.position.set(-0.54, by, bz);
      const blade = new THREE.Mesh(binderGeo, pearlTiMat);
      if (side < 0) blade.scale.z = -1;
      blade.rotation.y = side * -0.42;
      blade.rotation.x = side * rollSign;
      const plasmaFin = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.05, 0.1), hdrEmissiveMat);
      plasmaFin.position.set(-0.84, 0.02, side * 0.44);
      plasmaFin.rotation.y = side * -0.56;
      plasmaFin.rotation.x = side * rollSign;
      const goldTrim = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.09, 0.07), goldServoMat);
      goldTrim.position.set(-0.68, 0.03, side * 0.28);
      goldTrim.rotation.y = side * -0.54;
      goldTrim.rotation.x = side * rollSign;
      bPivot.add(blade, plasmaFin, goldTrim);
      bodyGroup.add(bPivot);
      registerLimb(bPivot, kind, 0);
    }

    mount = {
      singleWeaponPos: [0.38, 0.26, 0.88],
      twinWeaponPos: [0.1, 0.96, 0],
      backpackPos: [-0.64, 0.48, 0],
      sensorPos: [0.08, 1.58, 0],
      batteryPos: [-0.6, 0.22, 0],
      coolingPos: [-0.74, 0.7, 0],
      navPos: [0.06, 0.88, 1.18],
      baseHoverY: 2.34,
    };
  } else {
    // -----------------------------------------------------------------------
    // 🤖 人型・汎用二足メカ [HUMANOID] (alli_std) — MG/RG級 戦術二足ロボット
    // -----------------------------------------------------------------------
    const torsoCore = new THREE.Mesh(makeRoundedBox(0.84, 0.88, 0.96, 0.06), innerFrameMat);
    torsoCore.position.set(0, 0.4, 0);
    const chestArmor = new THREE.Mesh(
      makeBeveledPlate(
        [
          [-0.44, -0.32],
          [0.48, -0.24],
          [0.6, 0.14],
          [0.32, 0.42],
          [-0.44, 0.4],
        ],
        0.96,
        0.04,
      ),
      primaryArmorMat,
    );
    chestArmor.position.set(0.06, 0.46, 0);
    const chestCenter = new THREE.Mesh(makeRoundedBox(0.28, 0.56, 0.36, 0.035), secondaryArmorMat);
    chestCenter.position.set(0.54, 0.46, 0);
    chestCenter.rotation.z = -0.14;
    const chestCore = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.26), hdrEmissiveMat);
    chestCore.position.set(0.66, 0.48, 0);
    const collar = new THREE.Mesh(makeRoundedBox(0.56, 0.2, 0.72, 0.03), secondaryArmorMat);
    collar.position.set(0.04, 0.92, 0);

    const waist = new THREE.Mesh(makeRoundedBox(0.5, 0.34, 0.56, 0.04), innerFrameMat);
    waist.position.set(0, -0.14, 0);
    addHydraulicPiston(bodyGroup, [0.14, 0.04, -0.26], [0.14, -0.36, -0.28], 0.042, 0.022, innerFrameMat, chromeMat, goldServoMat);
    addHydraulicPiston(bodyGroup, [0.14, 0.04, 0.26], [0.14, -0.36, 0.28], 0.042, 0.022, innerFrameMat, chromeMat, goldServoMat);

    const pelvis = new THREE.Mesh(makeRoundedBox(0.76, 0.34, 0.92, 0.05), primaryArmorMat);
    pelvis.position.set(0, -0.44, 0);
    const frontSkirt = new THREE.Mesh(
      makeBeveledPlate(
        [
          [-0.14, -0.3],
          [0.14, -0.24],
          [0.12, 0.14],
          [-0.14, 0.16],
        ],
        0.72,
        0.025,
      ),
      secondaryArmorMat,
    );
    frontSkirt.position.set(0.38, -0.5, 0);
    frontSkirt.rotation.z = 0.2;
    bodyGroup.add(torsoCore, chestArmor, chestCenter, chestCore, collar, waist, pelvis, frontSkirt);

    for (const side of [-1, 1]) {
      addVentLouvers(bodyGroup, 0.54, 0.5, side * 0.32, 3, 0.14, 0.24, 0.2, innerFrameMat, amberGlowMat);
    }

    // 面取りメカヘッド＋発光バイザー＋V字ブレードアンテナ＋カメラアイ
    const head = new THREE.Group();
    head.position.set(0.08, 1.24, 0);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.26, 12), innerFrameMat);
    neck.position.set(-0.02, -0.22, 0);
    const helm = new THREE.Mesh(
      makeBeveledPlate(
        [
          [-0.32, -0.18],
          [0.26, -0.18],
          [0.34, 0.04],
          [0.16, 0.26],
          [-0.32, 0.24],
        ],
        0.48,
        0.03,
      ),
      primaryArmorMat,
    );
    const chinGuard = new THREE.Mesh(makeRoundedBox(0.18, 0.14, 0.32, 0.02), secondaryArmorMat);
    chinGuard.position.set(0.24, -0.1, 0);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.11, 0.48), hdrEmissiveMat);
    visor.position.set(0.24, 0.02, 0);
    const topSensor = new THREE.Mesh(makeRoundedBox(0.42, 0.16, 0.16, 0.025), secondaryArmorMat);
    topSensor.position.set(-0.02, 0.28, 0);
    const camJewel = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.1), hdrEmissiveMat);
    camJewel.position.set(0.2, 0.28, 0);
    head.add(neck, helm, chinGuard, visor, topSensor, camJewel);

    const vFinGeo = makeBeveledPlate(
      [
        [0, 0],
        [0.06, 0.54],
        [-0.06, 0.6],
        [-0.08, 0.06],
      ],
      0.035,
      0.008,
    );
    for (const side of [-1, 1]) {
      const vFin = new THREE.Mesh(vFinGeo, chromeMat);
      vFin.position.set(0.26, 0.16, side * 0.04);
      vFin.rotation.x = side * 0.85;
      vFin.rotation.z = 0.22;
      head.add(vFin);
    }
    bodyGroup.add(head);

    // 面取りショルダーアーマー＆可動腕＋戦術バックラーシールド
    for (const side of [-1, 1]) {
      const pauldron = new THREE.Mesh(
        makeBeveledPlate(
          [
            [-0.34, -0.18],
            [0.34, -0.18],
            [0.4, 0.18],
            [0.06, 0.3],
            [-0.36, 0.2],
          ],
          0.48,
          0.032,
        ),
        secondaryArmorMat,
      );
      pauldron.position.set(0, 0.74, side * 0.84);
      pauldron.rotation.x = side * -0.22;
      const shoulderStripe = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 0.5), primaryArmorMat);
      shoulderStripe.position.set(0, 0.86, side * 0.88);
      shoulderStripe.rotation.x = side * -0.22;
      bodyGroup.add(pauldron, shoulderStripe);

      const armPivot = new THREE.Group();
      armPivot.position.set(0.02, 0.52, side * 0.82);
      addServoJointDrum(armPivot, 0, 0, 0, 0.14, 0.22, 'z', innerFrameMat, goldServoMat);
      const upperArm = new THREE.Mesh(makeRoundedBox(0.26, 0.46, 0.26, 0.04), innerFrameMat);
      upperArm.position.set(0.04, -0.22, 0);
      addServoJointDrum(armPivot, 0.06, -0.4, 0, 0.12, 0.24, 'z', innerFrameMat, goldServoMat);
      const forearm = new THREE.Mesh(makeRoundedBox(0.64, 0.26, 0.3, 0.04), primaryArmorMat);
      forearm.position.set(0.34, -0.28, 0);
      armPivot.add(upperArm, forearm);

      if (side < 0) {
        const shield = new THREE.Mesh(
          makeBeveledPlate(
            [
              [-0.44, -0.34],
              [0.36, -0.34],
              [0.52, 0.0],
              [0.36, 0.34],
              [-0.44, 0.34],
            ],
            0.12,
            0.024,
          ),
          secondaryArmorMat,
        );
        shield.position.set(0.42, -0.24, -0.24);
        const shieldTrim = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.075, 0.14), hdrEmissiveMat);
        shieldTrim.position.set(0.42, -0.24, -0.26);
        armPivot.add(shield, shieldTrim);
      }
      bodyGroup.add(armPivot);
      registerLimb(armPivot, side < 0 ? 'armL' : 'armR', 0);
    }

    // 二足スラスター脚部（露出油圧ピストン＋面取り脛装甲＋分割ブーツ）
    for (const side of [-1, 1]) {
      const legPivot = new THREE.Group();
      legPivot.position.set(0, -0.56, side * 0.34);
      addServoJointDrum(legPivot, 0, 0, 0, 0.16, 0.26, 'z', innerFrameMat, goldServoMat);
      const thigh = new THREE.Mesh(makeRoundedBox(0.42, 0.6, 0.36, 0.05), primaryArmorMat);
      thigh.position.set(0.04, -0.3, 0);
      addServoJointDrum(legPivot, 0.04, -0.58, 0, 0.14, 0.32, 'z', innerFrameMat, goldServoMat);
      const kneeArmor = new THREE.Mesh(makeRoundedBox(0.28, 0.32, 0.36, 0.04), secondaryArmorMat);
      kneeArmor.position.set(0.24, -0.58, 0);
      const shin = new THREE.Mesh(
        makeBeveledPlate(
          [
            [-0.22, -0.4],
            [0.2, -0.38],
            [0.18, 0.34],
            [-0.26, 0.32],
          ],
          0.36,
          0.032,
        ),
        primaryArmorMat,
      );
      shin.position.set(-0.04, -0.94, 0);
      shin.rotation.z = -0.12;
      addHydraulicPiston(legPivot, [-0.12, -0.6, 0], [-0.2, -1.24, 0], 0.046, 0.024, innerFrameMat, chromeMat, goldServoMat);
      const boot = new THREE.Mesh(makeRoundedBox(0.78, 0.22, 0.38, 0.04), secondaryArmorMat);
      boot.position.set(0.14, -1.4, 0);
      const soleGlow = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.24), hdrEmissiveMat);
      soleGlow.position.set(-0.04, -1.5, 0);
      legPivot.add(thigh, kneeArmor, shin, boot, soleGlow);
      bodyGroup.add(legPivot);
      registerLimb(legPivot, side < 0 ? 'legL' : 'legR', 0);
    }

    mount = {
      singleWeaponPos: [0.36, 0.24, 0.84],
      twinWeaponPos: [0.08, 0.92, 0],
      backpackPos: [-0.6, 0.44, 0],
      sensorPos: [0.08, 1.54, 0],
      batteryPos: [-0.58, 0.18, 0],
      coolingPos: [-0.68, 0.68, 0],
      navPos: [0.04, 0.84, 1.1],
      baseHoverY: 2.24,
    };
  }

  const baseHoverY = mount.baseHoverY;
  bodyGroup.position.y = baseHoverY;

  // 識別航法ストロボ灯（左舷赤／右舷緑 HDR発光）
  for (const side of [-1, 1]) {
    const navMat = new THREE.MeshBasicMaterial({
      color: side < 0 ? 0xef4444 : 0x22c55e,
      toneMapped: false,
    });
    navStrobeMaterials.push(navMat);
    const navBulb = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), navMat);
    navBulb.position.set(mount.navPos[0], mount.navPos[1], side * mount.navPos[2]);
    navBulb.userData.noShadow = true;
    bodyGroup.add(navBulb);
  }

  // =========================================================================
  // 2. ロボット背面ブースター／推進パック＋駆動機関（7×6組合せ対応）
  // =========================================================================
  const motorDef = MOTORS[loadout.motorId];
  const motorAccentMat = makePhysicalMat(motorDef.accentHex, {
    emissive: motorDef.accentHex,
    emissiveIntensity: 2.0,
    roughness: 0.22,
    metalness: 0.55,
    toneMapped: false,
  });
  const plumeColor = isPlayer ? motorDef.plumeColor : 0xfb375e;
  const thrustPlumes: THREE.Mesh[] = [];
  const rcsLeftPlumes: THREE.Mesh[] = [];
  const rcsRightPlumes: THREE.Mesh[] = [];

  const packGroup = new THREE.Group();
  packGroup.position.set(mount.backpackPos[0], mount.backpackPos[1], mount.backpackPos[2]);
  bodyGroup.add(packGroup);

  const packCore = new THREE.Mesh(makeRoundedBox(0.5, 0.58, 0.8, 0.05), innerFrameMat);
  const packArmor = new THREE.Mesh(makeRoundedBox(0.32, 0.48, 0.68, 0.04), secondaryArmorMat);
  packArmor.position.x = -0.14;
  packGroup.add(packCore, packArmor);

  if (loadout.motorId === 'micro_turboshaft') {
    for (const side of [-1, 1]) {
      const turb = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.9, 14), innerFrameMat);
      turb.rotation.z = Math.PI / 2;
      turb.position.set(-0.24, -0.06, side * 0.44);
      const glow = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.04, 8, 18), motorAccentMat);
      glow.rotation.y = Math.PI / 2;
      glow.position.set(-0.68, -0.06, side * 0.44);
      packGroup.add(turb, glow);
    }
  } else if (loadout.motorId === 'pde_combustor') {
    for (const side of [-1, 1]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.25, 1.1, 14), secondaryArmorMat);
      tube.rotation.z = Math.PI / 2;
      tube.position.set(-0.34, -0.04, side * 0.48);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 8, 18), motorAccentMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(-0.76, -0.04, side * 0.48);
      packGroup.add(tube, ring);
    }
  } else if (loadout.motorId === 'axial_flux') {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 18), goldServoMat);
    drum.rotation.z = Math.PI / 2;
    drum.position.set(-0.3, 0, 0);
    packGroup.add(drum);
  } else if (loadout.motorId === 'hall_ion_core') {
    const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.06, 10, 24), motorAccentMat);
    coreRing.rotation.y = Math.PI / 2;
    coreRing.position.set(-0.32, 0, 0);
    packGroup.add(coreRing);
  } else {
    const coreLED = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.44), motorAccentMat);
    coreLED.position.set(-0.3, 0, 0);
    packGroup.add(coreLED);
  }

  // 推進パック種別
  if (loadout.propulsorId === 'ducted_quad_fan') {
    const offsets: [number, number][] = [
      [0.18, -0.58],
      [0.18, 0.58],
      [-0.22, -0.54],
      [-0.22, 0.54],
    ];
    for (const [oy, oz] of offsets) {
      const duct = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.36, 16, 1, true), innerFrameMat);
      duct.rotation.z = Math.PI / 2;
      duct.position.set(-0.22, oy, oz);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.036, 8, 18), chromeMat);
      lip.rotation.y = Math.PI / 2;
      lip.position.set(-0.4, oy, oz);
      const rotor = new THREE.Group();
      rotor.position.set(-0.2, oy, oz);
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.38, 0.06), motorAccentMat);
        blade.rotation.x = (b * Math.PI) / 3;
        rotor.add(blade);
      }
      rotorMeshes.push(rotor);
      packGroup.add(duct, lip, rotor);

      const plume = makePlumeMesh(plumeColor, 0.14, 0.92);
      plume.position.set(-0.44, oy, oz);
      packGroup.add(plume);
      thrustPlumes.push(plume);
    }
  } else if (loadout.propulsorId === 'triblade_carbon') {
    for (const side of [-1, 1]) {
      const pylon = new THREE.Mesh(makeRoundedBox(0.2, 0.16, 0.8, 0.03), carbonMat);
      pylon.position.set(-0.14, 0.22, side * 0.58);
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.3, 14), motorAccentMat);
      pod.position.set(-0.18, 0.28, side * 0.98);
      const hub = new THREE.Group();
      hub.position.set(-0.18, 0.45, side * 0.98);
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.025, 0.09), carbonMat);
        blade.rotation.y = (b * Math.PI * 2) / 3;
        hub.add(blade);
      }
      rotorMeshes.push(hub);
      packGroup.add(pylon, pod, hub);

      const plume = makePlumeMesh(plumeColor, 0.18, 1.08);
      plume.position.set(-0.44, 0.14, side * 0.72);
      packGroup.add(plume);
      thrustPlumes.push(plume);
    }
  } else if (loadout.propulsorId === 'coaxial_contra') {
    for (const side of [-1, 1]) {
      const boom = new THREE.Mesh(makeRoundedBox(0.32, 0.2, 0.84, 0.035), secondaryArmorMat);
      boom.position.set(-0.14, 0.1, side * 0.62);
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.5, 16), innerFrameMat);
      pod.position.set(-0.18, 0.12, side * 1.02);
      const topHub = new THREE.Group();
      topHub.position.set(-0.18, 0.41, side * 1.02);
      const botHub = new THREE.Group();
      botHub.position.set(-0.18, -0.17, side * 1.02);
      botHub.userData.reverseSpin = true;
      for (let b = 0; b < 2; b++) {
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.028, 0.09), chromeMat);
        b1.rotation.y = (b * Math.PI) / 2;
        topHub.add(b1);
        const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.028, 0.09), carbonMat);
        b2.rotation.y = (b * Math.PI) / 2 + 0.45;
        botHub.add(b2);
      }
      rotorMeshes.push(topHub, botHub);
      packGroup.add(boom, pod, topHub, botHub);

      const plume = makePlumeMesh(plumeColor, 0.22, 1.2);
      plume.position.set(-0.48, 0.12, side * 0.96);
      packGroup.add(plume);
      thrustPlumes.push(plume);
    }
  } else if (loadout.propulsorId === 'impeller_rcs_pack') {
    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(makeRoundedBox(0.98, 0.44, 0.46, 0.05), secondaryArmorMat);
      pod.position.set(-0.22, 0.08, side * 0.7);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.038, 8, 18), motorAccentMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(-0.72, 0.08, side * 0.7);
      packGroup.add(pod, ring);

      const plume = makePlumeMesh(plumeColor, 0.22, 1.28);
      plume.position.set(-0.78, 0.08, side * 0.7);
      packGroup.add(plume);
      thrustPlumes.push(plume);

      for (const nx of [0.22, -0.45]) {
        const nozzle = new THREE.Mesh(makeRoundedBox(0.18, 0.14, 0.2, 0.025), chromeMat);
        nozzle.position.set(nx, 0.1, side * 0.94);
        packGroup.add(nozzle);
        const rcs = makeRcsPlumeMesh(side);
        rcs.position.set(nx, 0.1, side * 1.0);
        packGroup.add(rcs);
        if (side < 0) rcsLeftPlumes.push(rcs);
        else rcsRightPlumes.push(rcs);
      }
    }
  } else if (loadout.propulsorId === 'vector_nozzle_3d') {
    for (const side of [-1, 1]) {
      const housing = new THREE.Mesh(makeRoundedBox(0.94, 0.38, 0.44, 0.045), innerFrameMat);
      housing.position.set(-0.26, 0.08, side * 0.66);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.48, 14), chromeMat);
      tip.rotation.z = Math.PI / 2;
      tip.rotation.y = side * 0.16;
      tip.position.set(-0.84, 0.08, side * 0.66);
      const glow = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.04, 8, 18), motorAccentMat);
      glow.rotation.y = Math.PI / 2;
      glow.position.set(-1.04, 0.08, side * 0.66);
      packGroup.add(housing, tip, glow);

      const plume = makePlumeMesh(plumeColor, 0.23, 1.44);
      plume.position.set(-1.08, 0.08, side * 0.66);
      packGroup.add(plume);
      thrustPlumes.push(plume);

      const rcs = makeRcsPlumeMesh(side);
      rcs.position.set(0.16, 0.12, side * 0.92);
      packGroup.add(rcs);
      if (side < 0) rcsLeftPlumes.push(rcs);
      else rcsRightPlumes.push(rcs);
    }
  } else {
    const ionMat = makePhysicalMat(0x38bdf8, {
      emissive: 0x38bdf8,
      emissiveIntensity: 2.5,
      toneMapped: false,
    });
    for (const side of [-1, 1]) {
      const pylon = new THREE.Mesh(makeRoundedBox(0.78, 0.18, 0.26, 0.03), innerFrameMat);
      pylon.position.set(-0.22, 0.1, side * 0.68);
      const gridRing = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.055, 10, 24), ionMat);
      gridRing.rotation.y = Math.PI / 2;
      gridRing.position.set(-0.7, 0.1, side * 0.72);
      packGroup.add(pylon, gridRing);

      const plume = makePlumeMesh(plumeColor, 0.22, 1.28);
      plume.position.set(-0.8, 0.1, side * 0.72);
      packGroup.add(plume);
      thrustPlumes.push(plume);
    }
  }

  if (rcsLeftPlumes.length === 0) {
    for (const side of [-1, 1]) {
      const rcs = makeRcsPlumeMesh(side);
      rcs.position.set(0.14, 0.1, side * 0.78);
      packGroup.add(rcs);
      if (side < 0) rcsLeftPlumes.push(rcs);
      else rcsRightPlumes.push(rcs);
    }
  }

  // =========================================================================
  // 3. センサー・FCS（5種）＋ 姿勢制御AI／ジャイロ（5種）
  // =========================================================================
  const sensorGroup = new THREE.Group();
  sensorGroup.position.set(mount.sensorPos[0], mount.sensorPos[1], mount.sensorPos[2]);
  bodyGroup.add(sensorGroup);

  if (loadout.sensorId === 'aesa_radar') {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.26, 10), innerFrameMat);
    const radome = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 8), secondaryArmorMat);
    radome.position.y = 0.16;
    const edge = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.03, 8, 18), hdrEmissiveMat);
    edge.rotation.x = Math.PI / 2;
    edge.position.y = 0.16;
    sensorGroup.add(mast, radome, edge);
  } else if (loadout.sensorId === 'flir_wide') {
    const pod = new THREE.Mesh(makeRoundedBox(0.32, 0.18, 0.4, 0.03), innerFrameMat);
    const flirLens = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.1, 12), amberGlowMat);
    flirLens.rotation.z = Math.PI / 2;
    flirLens.position.set(0.18, 0, 0);
    sensorGroup.add(pod, flirLens);
  } else if (loadout.sensorId === 'laser_designator') {
    const turret = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), secondaryArmorMat);
    const greenLaser = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 0.16, 10),
      makePhysicalMat(0x34d399, { emissive: 0x34d399, emissiveIntensity: 2.3, toneMapped: false }),
    );
    greenLaser.rotation.z = Math.PI / 2;
    greenLaser.position.set(0.18, 0, 0.08);
    sensorGroup.add(turret, greenLaser);
  } else if (loadout.sensorId === 'neural_fcs') {
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.032, 8, 20), hdrEmissiveMat);
    crown.rotation.x = Math.PI / 2;
    crown.position.y = 0.1;
    const node = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), glassLensMat);
    node.position.y = 0.12;
    sensorGroup.add(crown, node);
  } else {
    const optic = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), innerFrameMat);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.1, 10), glassLensMat);
    lens.rotation.z = Math.PI / 2;
    lens.position.set(0.12, 0, 0);
    sensorGroup.add(optic, lens);
  }

  if (loadout.avionicsId === 'cmg_stabilizer') {
    const cmgRing = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.05, 8, 22), goldServoMat);
    cmgRing.rotation.x = Math.PI / 2;
    cmgRing.position.set(0, 0.38, 0);
    rotorMeshes.push(cmgRing);
    packGroup.add(cmgRing);
  } else if (loadout.avionicsId === 'neural_fbw' || loadout.avionicsId === 'ring_laser_gyro') {
    for (const side of [-1, 1]) {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.56, 8), chromeMat);
      ant.position.set(-0.08, 0.52, side * 0.34);
      ant.rotation.z = 0.28;
      packGroup.add(ant);
    }
  }

  // =========================================================================
  // 4. バッテリー電源（5種）＋ 冷却装置（5種）
  // =========================================================================
  const battGroup = new THREE.Group();
  battGroup.position.set(mount.batteryPos[0], mount.batteryPos[1], mount.batteryPos[2]);
  bodyGroup.add(battGroup);

  if (loadout.batteryId === 'flywheel_sc_pwr') {
    const scMat = makePhysicalMat(0x22d3ee, {
      emissive: 0x22d3ee,
      emissiveIntensity: 2.2,
      roughness: 0.18,
      toneMapped: false,
    });
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 18), innerFrameMat);
    drum.rotation.z = Math.PI / 2;
    const glowRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.048, 8, 24), scMat);
    glowRing.rotation.y = Math.PI / 2;
    glowRing.position.x = -0.14;
    rotorMeshes.push(glowRing);
    battGroup.add(drum, glowRing);
  } else if (loadout.batteryId === 'fuel_cell_hb') {
    const tankMat = makePhysicalMat(0x0f766e, { roughness: 0.26, metalness: 0.62, clearcoat: 0.6 });
    for (const side of [-1, 1]) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.72, 14), tankMat);
      tank.position.set(-0.18, 0, side * 0.32);
      battGroup.add(tank);
    }
  } else if (loadout.batteryId === 'supercap_burst') {
    for (const side of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.62, 14), chromeMat);
      cap.position.set(-0.16, 0, side * 0.28);
      battGroup.add(cap);
    }
  } else {
    const cellColor = loadout.batteryId === 'high_c_lipo' ? 0x3b82f6 : 0x475569;
    const cellMat = makePhysicalMat(cellColor, { roughness: 0.35, metalness: 0.55, clearcoat: 0.4 });
    const pack = new THREE.Mesh(makeRoundedBox(0.28, 0.34, 0.52, 0.035), cellMat);
    pack.position.set(-0.16, 0, 0);
    battGroup.add(pack);
  }

  const coolGroup = new THREE.Group();
  coolGroup.position.set(mount.coolingPos[0], mount.coolingPos[1], mount.coolingPos[2]);
  bodyGroup.add(coolGroup);

  if (loadout.coolingId === 'phase_radiator_wing') {
    const radMat = makePhysicalMat(0x38bdf8, {
      emissive: 0x0284c7,
      emissiveIntensity: 0.95,
      roughness: 0.2,
      clearcoat: 0.8,
    });
    thermalMaterials.push(radMat);
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(makeRoundedBox(0.94, 0.06, 0.54, 0.02), radMat);
      wing.position.set(-0.24, 0.14, side * 0.68);
      wing.rotation.x = side * 0.42;
      coolGroup.add(wing);
    }
  } else if (loadout.coolingId === 'pcm_thermal_sink') {
    const finMat = makePhysicalMat(0x8899ac, { roughness: 0.24, metalness: 0.86 });
    thermalMaterials.push(finMat);
    for (let i = -2; i <= 2; i++) {
      const fin = new THREE.Mesh(makeRoundedBox(0.62, 0.28, 0.05, 0.015), finMat);
      fin.position.set(-0.18, 0.08, i * 0.16);
      coolGroup.add(fin);
    }
  } else if (loadout.coolingId === 'micro_liquid_loop') {
    const coolantMat = makePhysicalMat(0x0284c7, {
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });
    thermalMaterials.push(coolantMat);
    for (const side of [-1, 1]) {
      const rad = new THREE.Mesh(makeRoundedBox(0.38, 0.26, 0.22, 0.03), coolantMat);
      rad.position.set(-0.22, 0.04, side * 0.4);
      coolGroup.add(rad);
    }
  } else if (loadout.coolingId === 'cu_vapor_chamber') {
    const cuSink = makePhysicalMat(0xd97706, { roughness: 0.24, metalness: 0.9 });
    thermalMaterials.push(cuSink);
    const plate = new THREE.Mesh(makeRoundedBox(0.56, 0.12, 0.66, 0.025), cuSink);
    plate.position.set(-0.14, 0.08, 0);
    coolGroup.add(plate);
  } else {
    const heatMat = makePhysicalMat(0x64748b, { roughness: 0.34, metalness: 0.78 });
    thermalMaterials.push(heatMat);
    for (const side of [-1, 1]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.56, 10), heatMat);
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(-0.14, 0.08, side * 0.26);
      coolGroup.add(pipe);
    }
  }

  // =========================================================================
  // 5. ロボット搭載16種武装ユニット（高精細面取り造形＋HDR発光アクセント）
  // =========================================================================
  const weaponGroup = new THREE.Group();
  const isTwinPod = TWIN_POD_WEAPONS.has(loadout.weaponId);
  const wPos = isTwinPod ? mount.twinWeaponPos : mount.singleWeaponPos;
  const baseWeaponX = wPos[0];
  weaponGroup.position.set(wPos[0], wPos[1], wPos[2]);
  bodyGroup.add(weaponGroup);

  const weaponDef = WEAPONS[loadout.weaponId];
  const weaponAccent = new THREE.Color(weaponDef.color).getHex();
  const wGlowMat = makePhysicalMat(weaponAccent, {
    emissive: weaponAccent,
    emissiveIntensity: 2.3,
    roughness: 0.18,
    toneMapped: false,
  });

  let muzzleX = 1.9;
  switch (loadout.weaponId) {
    case 'autocannon_20': {
      const shroud = new THREE.Mesh(makeRoundedBox(1.18, 0.28, 0.36, 0.04), innerFrameMat);
      shroud.position.set(0.65, 0, 0);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 1.36, 14), chromeMat);
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(1.26, 0, 0);
      const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.22, 12), innerFrameMat);
      muzzleBrake.rotation.z = Math.PI / 2;
      muzzleBrake.position.set(1.88, 0, 0);
      const mag = new THREE.Mesh(makeRoundedBox(0.46, 0.24, 0.28, 0.03), secondaryArmorMat);
      mag.position.set(0.55, 0, 0.34);
      const sight = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.08), wGlowMat);
      sight.position.set(0.82, 0.16, 0);
      weaponGroup.add(shroud, barrel, muzzleBrake, mag, sight);
      muzzleX = 2.0;
      break;
    }
    case 'burst_127': {
      const receiver = new THREE.Mesh(makeRoundedBox(1.06, 0.26, 0.3, 0.04), innerFrameMat);
      receiver.position.set(0.6, 0, 0);
      const longBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 1.88, 14), chromeMat);
      longBarrel.rotation.z = Math.PI / 2;
      longBarrel.position.set(1.48, 0, 0);
      const optic = new THREE.Mesh(makeRoundedBox(0.44, 0.14, 0.14, 0.025), wGlowMat);
      optic.position.set(0.75, 0.2, 0);
      weaponGroup.add(receiver, longBarrel, optic);
      muzzleX = 2.44;
      break;
    }
    case 'gau19_rotary': {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.56, 16), secondaryArmorMat);
      drum.rotation.z = Math.PI / 2;
      drum.position.set(0.58, 0, 0);
      const cluster = new THREE.Group();
      cluster.position.set(1.45, 0, 0);
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3;
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.52, 10), chromeMat);
        b.rotation.z = Math.PI / 2;
        b.position.set(0, Math.sin(a) * 0.1, Math.cos(a) * 0.1);
        cluster.add(b);
      }
      const clampRing = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 14), wGlowMat);
      clampRing.rotation.z = Math.PI / 2;
      clampRing.position.set(0.45, 0, 0);
      cluster.add(clampRing);
      weaponGroup.add(drum, cluster);
      muzzleX = 2.26;
      break;
    }
    case 'flechette_pod': {
      const housing = new THREE.Mesh(makeRoundedBox(1.12, 0.42, 0.72, 0.05), secondaryArmorMat);
      housing.position.set(0.75, 0, 0);
      weaponGroup.add(housing);
      const offsets: [number, number][] = [
        [0.08, 0],
        [0.08, -0.2],
        [0.08, 0.2],
        [-0.08, -0.11],
        [-0.08, 0.11],
      ];
      for (const [oy, oz] of offsets) {
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.74, 12), chromeMat);
        tube.rotation.z = Math.PI / 2;
        tube.position.set(1.26, oy, oz);
        weaponGroup.add(tube);
      }
      muzzleX = 1.68;
      break;
    }
    case 'airburst_30': {
      const body = new THREE.Mesh(makeRoundedBox(1.24, 0.34, 0.42, 0.045), secondaryArmorMat);
      body.position.set(0.62, 0, 0);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.44, 14), chromeMat);
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(1.36, 0, 0);
      const progRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.045, 8, 18), wGlowMat);
      progRing.rotation.y = Math.PI / 2;
      progRing.position.set(1.98, 0, 0);
      weaponGroup.add(body, barrel, progRing);
      muzzleX = 2.15;
      break;
    }
    case 'fpv_bomblet': {
      for (const side of [-1, 1]) {
        const rack = new THREE.Mesh(makeRoundedBox(0.94, 0.24, 0.34, 0.035), innerFrameMat);
        rack.position.set(0.55, 0.06, side * 0.74);
        const bomb = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.68, 12), secondaryArmorMat);
        bomb.rotation.z = Math.PI / 2;
        bomb.position.set(0.76, -0.04, side * 0.74);
        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.24, 10), wGlowMat);
        nose.rotation.z = -Math.PI / 2;
        nose.position.set(1.2, -0.04, side * 0.74);
        weaponGroup.add(rack, bomb, nose);
      }
      muzzleX = 1.38;
      break;
    }
    case 'apkws_rocket': {
      for (const side of [-1, 1]) {
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.18, 16), secondaryArmorMat);
        pod.rotation.z = Math.PI / 2;
        pod.position.set(0.64, 0.08, side * 0.78);
        const face = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.08, 14), wGlowMat);
        face.rotation.z = Math.PI / 2;
        face.position.set(1.24, 0.08, side * 0.78);
        weaponGroup.add(pod, face);
      }
      muzzleX = 1.38;
      break;
    }
    case 'coilgun_35': {
      const breech = new THREE.Mesh(makeRoundedBox(0.98, 0.38, 0.56, 0.045), innerFrameMat);
      breech.position.set(0.45, 0, 0);
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(makeRoundedBox(2.08, 0.14, 0.12, 0.025), chromeMat);
        rail.position.set(1.38, 0, side * 0.18);
        weaponGroup.add(rail);
      }
      for (let c = 0; c < 4; c++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.046, 8, 20), wGlowMat);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(0.85 + c * 0.42, 0, 0);
        weaponGroup.add(ring);
      }
      muzzleX = 2.52;
      break;
    }
    case 'mam_l_glide': {
      for (const side of [-1, 1]) {
        const pylon = new THREE.Mesh(makeRoundedBox(0.84, 0.12, 0.24, 0.025), innerFrameMat);
        pylon.position.set(0.52, 0.08, side * 0.76);
        const munition = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.24, 14), chromeMat);
        munition.rotation.z = Math.PI / 2;
        munition.position.set(0.82, -0.04, side * 0.76);
        const seeker = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), wGlowMat);
        seeker.position.set(1.44, -0.04, side * 0.76);
        const fin = new THREE.Mesh(makeRoundedBox(0.22, 0.34, 0.34, 0.02), secondaryArmorMat);
        fin.position.set(0.32, -0.04, side * 0.76);
        weaponGroup.add(pylon, munition, seeker, fin);
      }
      muzzleX = 1.56;
      break;
    }
    case 'lancet_loiter': {
      const rail = new THREE.Mesh(makeRoundedBox(1.42, 0.14, 0.28, 0.025), innerFrameMat);
      rail.position.set(0.55, 0.18, 0);
      const subBody = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 12), secondaryArmorMat);
      subBody.rotation.z = Math.PI / 2;
      subBody.position.set(0.78, 0.34, 0);
      const xWing1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.64, 0.05), wGlowMat);
      xWing1.rotation.x = Math.PI / 4;
      xWing1.position.set(0.85, 0.34, 0);
      const xWing2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.64, 0.05), wGlowMat);
      xWing2.rotation.x = -Math.PI / 4;
      xWing2.position.set(0.85, 0.34, 0);
      weaponGroup.add(rail, subBody, xWing1, xWing2);
      muzzleX = 1.42;
      break;
    }
    case 'ba7_tandem': {
      for (const side of [-1, 1]) {
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.56, 14), innerFrameMat);
        tube.rotation.z = Math.PI / 2;
        tube.position.set(0.75, 0.12, side * 0.76);
        const warhead = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 12), wGlowMat);
        warhead.rotation.z = -Math.PI / 2;
        warhead.position.set(1.64, 0.12, side * 0.76);
        weaponGroup.add(tube, warhead);
      }
      muzzleX = 1.82;
      break;
    }
    case 'brimstone_salvo': {
      for (const side of [-1, 1]) {
        const rack = new THREE.Mesh(makeRoundedBox(1.12, 0.24, 0.54, 0.035), secondaryArmorMat);
        rack.position.set(0.58, 0.12, side * 0.78);
        weaponGroup.add(rack);
        for (const dz of [-0.14, 0.14]) {
          const m = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 1.32, 12), chromeMat);
          m.rotation.z = Math.PI / 2;
          m.position.set(0.85, 0.08, side * 0.78 + dz);
          const dome = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), wGlowMat);
          dome.position.set(1.52, 0.08, side * 0.78 + dz);
          weaponGroup.add(m, dome);
        }
      }
      muzzleX = 1.66;
      break;
    }
    case 'spike_nlos': {
      const box = new THREE.Mesh(makeRoundedBox(1.38, 0.42, 0.54, 0.045), secondaryArmorMat);
      box.position.set(0.64, 0.16, 0);
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.38), wGlowMat);
      lens.position.set(1.36, 0.16, 0);
      weaponGroup.add(box, lens);
      muzzleX = 1.5;
      break;
    }
    case 'pulse_laser': {
      const emitterBody = new THREE.Mesh(makeRoundedBox(1.28, 0.32, 0.38, 0.04), secondaryArmorMat);
      emitterBody.position.set(0.68, 0, 0);
      const lensBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.38, 16), chromeMat);
      lensBarrel.rotation.z = Math.PI / 2;
      lensBarrel.position.set(1.32, 0, 0);
      const focusLens = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.18, 16), wGlowMat);
      focusLens.rotation.z = Math.PI / 2;
      focusLens.position.set(2.04, 0, 0);
      const sideCell = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.14, 0.56), wGlowMat);
      sideCell.position.set(0.82, 0.16, 0);
      weaponGroup.add(emitterBody, lensBarrel, focusLens, sideCell);
      muzzleX = 2.22;
      break;
    }
    case 'ew_hpm_emitter': {
      const gen = new THREE.Mesh(makeRoundedBox(1.02, 0.38, 0.52, 0.045), innerFrameMat);
      gen.position.set(0.55, 0.08, 0);
      const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.18, 0.34, 18), chromeMat);
      dish.rotation.z = -Math.PI / 2;
      dish.position.set(1.26, 0.08, 0);
      const emitter = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.055, 10, 24), wGlowMat);
      emitter.rotation.y = Math.PI / 2;
      emitter.position.set(1.44, 0.08, 0);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), wGlowMat);
      core.position.set(1.42, 0.08, 0);
      weaponGroup.add(gen, dish, emitter, core);
      muzzleX = 1.62;
      break;
    }
    case 'micro_missile':
    default: {
      for (const side of [-1, 1]) {
        const pod = new THREE.Mesh(makeRoundedBox(1.06, 0.36, 0.42, 0.04), secondaryArmorMat);
        pod.position.set(0.45, 0.14, side * 0.76);
        weaponGroup.add(pod);
        for (const tz of [-0.1, 0.1]) {
          const warhead = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.24, 10), wGlowMat);
          warhead.rotation.z = -Math.PI / 2;
          warhead.position.set(1.06, 0.14, side * 0.76 + tz);
          weaponGroup.add(warhead);
        }
      }
      muzzleX = 1.28;
      break;
    }
  }

  // HDRマズルフラッシュ発光体
  const muzzleGeo = new THREE.OctahedronGeometry(0.44, 1);
  const muzzleMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(weaponAccent).multiplyScalar(2.4),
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
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.2,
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
  (rig.shadowDisc.material as THREE.MeshBasicMaterial).opacity = 0.45 * altFade;

  const boostVal = v.boostIntensity ?? 0;
  const rotorSpeed = 16 + v.thrustIntensity * 18 + boostVal * 16;
  for (const r of rig.rotorMeshes) {
    const sign = r.userData?.reverseSpin ? -1 : 1;
    r.rotation.y = v.elapsed * rotorSpeed * sign;
  }

  // マルチ形態ロボット可動部アニメーション
  const moveRate = 5.5 + v.thrustIntensity * 7.5 + boostVal * 6.0;
  const flightSweep = v.thrustIntensity * 0.44 + boostVal * 0.34;
  for (const limb of rig.animatedLimbs) {
    const o = limb.obj;
    switch (limb.kind) {
      case 'legL':
        o.rotation.z = limb.baseRotZ - 0.14 - flightSweep + Math.sin(v.elapsed * 3.8) * 0.08;
        break;
      case 'legR':
        o.rotation.z = limb.baseRotZ - 0.18 - flightSweep - Math.sin(v.elapsed * 3.8) * 0.08;
        break;
      case 'armL':
        o.rotation.z = limb.baseRotZ + Math.sin(v.elapsed * 3.2) * 0.06;
        break;
      case 'armR':
        o.rotation.z = limb.baseRotZ + v.recoilAnim * 0.12;
        break;
      case 'quadLeg': {
        const strideAmp = 0.16 + v.thrustIntensity * 0.34 + boostVal * 0.2;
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
        const flap = Math.sin(v.elapsed * (5.2 + v.thrustIntensity * 4.5)) * (0.24 - boostVal * 0.14);
        o.rotation.x = limb.baseRotX + sign * flap;
        o.rotation.y = limb.baseRotY + sign * (-boostVal * 0.34 - v.thrustIntensity * 0.14);
        break;
      }
      case 'batWingL':
      case 'batWingR': {
        const sign = limb.kind === 'batWingL' ? -1 : 1;
        const beat = Math.sin(v.elapsed * (6.2 + v.thrustIntensity * 4.0)) * 0.22;
        o.rotation.x = limb.baseRotX + sign * beat;
        o.rotation.y = limb.baseRotY + sign * (-boostVal * 0.26);
        break;
      }
      case 'binderUL':
      case 'binderUR':
      case 'binderLL':
      case 'binderLR': {
        const flare = (v.overdrive ? 0.34 : 0) + boostVal * 0.24 + v.thrustIntensity * 0.1;
        const isLeft = limb.kind === 'binderUL' || limb.kind === 'binderLL';
        const isUpper = limb.kind === 'binderUL' || limb.kind === 'binderUR';
        o.rotation.y = limb.baseRotY + (isLeft ? flare : -flare);
        o.rotation.x = limb.baseRotX + (isUpper ? 1 : -1) * (isLeft ? -flare : flare) * 0.45;
        break;
      }
      case 'tail':
        o.rotation.y = limb.baseRotY + Math.sin(v.elapsed * 4.8) * (0.22 + v.thrustIntensity * 0.18);
        o.rotation.z = limb.baseRotZ + Math.cos(v.elapsed * 3.4) * 0.08;
        break;
      case 'antenna':
        o.rotation.z = limb.baseRotZ + Math.sin(v.elapsed * 7.5 + limb.phase) * 0.12;
        break;
    }
  }

  const strobeOn =
    v.elapsed % 1.2 < 0.14 || (v.elapsed % 1.2 > 0.22 && v.elapsed % 1.2 < 0.32);
  for (let i = 0; i < rig.navStrobeMaterials.length; i++) {
    rig.navStrobeMaterials[i].color
      .setHex(
        i === 0
          ? strobeOn
            ? 0xff5252
            : 0x5c1919
          : strobeOn
            ? 0x4ade80
            : 0x14532d,
      )
      .multiplyScalar(strobeOn ? 2.1 : 0.7);
  }

  rig.weaponGroup.position.x = rig.baseWeaponX - v.recoilAnim * 0.3;

  const muzzleMat = rig.muzzleFlash.material as THREE.MeshBasicMaterial;
  if (v.muzzleFlash > 0) {
    const s = 0.85 + Math.random() * 0.75;
    rig.muzzleFlash.scale.set(s * 1.5, s, s);
    muzzleMat.opacity = 0.94;
  } else {
    muzzleMat.opacity = 0;
  }

  const boost = (v.overdrive ? 1.55 : v.cooling ? 0.45 : 1.0) + boostVal * 0.95;
  const flicker = 0.85 + Math.random() * 0.3;
  const plumeScaleX = Math.max(0.2, (v.thrustIntensity + boostVal * 0.6) * boost * flicker);
  for (const plume of rig.thrustPlumes) {
    plume.scale.set(
      plumeScaleX,
      0.8 + (v.thrustIntensity + boostVal) * 0.35,
      0.8 + (v.thrustIntensity + boostVal) * 0.35,
    );
    const mat = plume.material as THREE.MeshBasicMaterial;
    mat.opacity = 0.36 + Math.min(0.64, (v.thrustIntensity + boostVal) * 0.65 * boost);
    if (v.cooling) {
      mat.color.setHex(0x93c5fd).multiplyScalar(1.8);
    } else if (boostVal > 0.35 || v.overdrive) {
      mat.color.setHex(0xf59e0b).multiplyScalar(2.1);
    } else {
      mat.color.setHex((plume.userData.baseColor as number) ?? 0x22d3ee).multiplyScalar(1.85);
    }
  }

  for (const rcs of rig.rcsLeftPlumes) {
    const mat = rcs.material as THREE.MeshBasicMaterial;
    mat.opacity = v.rcsLeftPulse * 0.88;
    rcs.scale.setScalar(0.5 + v.rcsLeftPulse * 0.8);
  }
  for (const rcs of rig.rcsRightPlumes) {
    const mat = rcs.material as THREE.MeshBasicMaterial;
    mat.opacity = v.rcsRightPulse * 0.88;
    rcs.scale.setScalar(0.5 + v.rcsRightPulse * 0.8);
  }

  const glow = v.overheated ? 1.0 : Math.max(0, (v.heatRatio - 0.45) / 0.55) * 0.82;
  for (const tMat of rig.thermalMaterials) {
    if (v.cooling) {
      tMat.emissive.setHex(0x38bdf8);
      tMat.emissiveIntensity = 1.25;
    } else if (glow > 0.05) {
      tMat.emissive.setHex(v.overheated ? 0xef4444 : 0xf97316);
      tMat.emissiveIntensity = glow * 1.8;
    } else {
      tMat.emissive.setHex(0x000000);
      tMat.emissiveIntensity = 0;
    }
  }

  for (const bMat of rig.bodyMaterials) {
    if (v.hitFlash > 0) {
      bMat.emissive.setHex(0xf8fafc);
      bMat.emissiveIntensity = 1.15;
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
      coneMat.color.setHex(0x22d3ee);
      coneMat.opacity = 0.2;
    } else if (v.stability >= 45) {
      coneMat.color.setHex(0xf59e0b);
      coneMat.opacity = 0.28;
    } else {
      coneMat.color.setHex(0xef4444);
      coneMat.opacity = 0.34;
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
