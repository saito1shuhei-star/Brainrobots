import * as THREE from 'three';
import { MOTORS, WEAPONS } from '../data/parts';
import { getSharedTextures, type PbrTextureSet } from './textures3d';
import type { Loadout, Team } from './types';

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

const BASE_AIM_CONE_HALF_ANGLE = 0.22;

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

function makeMat(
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
    bumpScale?: number;
    envMapIntensity?: number;
  } = {},
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.42,
    metalness: options.metalness ?? 0.55,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
    flatShading: false,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    side: options.side ?? THREE.FrontSide,
    envMapIntensity: options.envMapIntensity ?? 1.25,
  });
  if (options.texSet?.map) {
    mat.map = options.texSet.map;
  }
  if (options.texSet?.bumpMap) {
    mat.bumpMap = options.texSet.bumpMap;
    mat.bumpScale = options.bumpScale ?? 0.04;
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
    opacity: 0.82,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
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
    color: 0xe0f2fe,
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
  const baseHoverY = 1.48;
  bodyGroup.position.y = baseHoverY;
  root.add(bodyGroup);

  const isPlayer = team === 'player';
  const hullColor = isPlayer ? 0x2a5068 : 0x5c2230;
  const accentColor = isPlayer ? 0x22d3ee : 0xfb7185;
  const darkMetalColor = 0x1e293b;
  const lightMetalColor = 0x94a3b8;

  const hullMat = makeMat(hullColor, {
    roughness: 0.36,
    metalness: 0.62,
    texSet: textures.armorMetal,
    bumpScale: 0.035,
  });
  const armorMat = makeMat(isPlayer ? 0x475569 : 0x6b2737, {
    roughness: 0.44,
    metalness: 0.52,
    texSet: textures.armorMetal,
    bumpScale: 0.045,
  });
  const carbonMat = makeMat(isPlayer ? 0x222c38 : 0x3b1721, {
    roughness: 0.32,
    metalness: 0.45,
    texSet: textures.carbonWeave,
    bumpScale: 0.05,
  });
  const metalMat = makeMat(darkMetalColor, {
    roughness: 0.35,
    metalness: 0.78,
    texSet: textures.armorMetal,
    bumpScale: 0.025,
  });
  const lightMetalMat = makeMat(lightMetalColor, {
    roughness: 0.25,
    metalness: 0.85,
    envMapIntensity: 1.5,
  });
  const copperMat = makeMat(0xd97706, {
    roughness: 0.28,
    metalness: 0.85,
    envMapIntensity: 1.45,
  });
  const glassLensMat = makeMat(0x0b2538, {
    roughness: 0.08,
    metalness: 0.92,
    emissive: accentColor,
    emissiveIntensity: 0.35,
    envMapIntensity: 2.0,
  });
  const accentMat = makeMat(accentColor, {
    emissive: accentColor,
    emissiveIntensity: 1.05,
    roughness: 0.22,
    metalness: 0.3,
  });

  const bodyMaterials: THREE.MeshStandardMaterial[] = [hullMat, armorMat, carbonMat];
  const thermalMaterials: THREE.MeshStandardMaterial[] = [];
  const rotorMeshes: THREE.Object3D[] = [];
  const navStrobeMaterials: THREE.MeshBasicMaterial[] = [];

  // 接地アンビエントオクルージョン影ディスク
  const shadowRadiusMap: Record<Loadout['frameId'], number> = {
    stealth_comp: 1.42,
    cfrp_light: 1.58,
    alli_std: 1.85,
    gyro_frame: 1.96,
    orbital_ti: 2.02,
    sic_heavy: 2.18,
  };
  const shadowRadius = shadowRadiusMap[loadout.frameId];
  const shadowGeo = new THREE.CircleGeometry(shadowRadius, 24);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x020617,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.03;
  shadowDisc.userData.noShadow = true;
  root.add(shadowDisc);

  // =====================================
  // 1. 高精細フレーム（6種）
  // =====================================
  if (loadout.frameId === 'cfrp_light') {
    const core = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.5, 1.02), carbonMat);
    bodyGroup.add(core);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.35, 8), carbonMat);
    nose.rotation.z = -Math.PI / 2;
    nose.position.set(1.48, 0, 0);
    bodyGroup.add(nose);

    const upperCowling = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.2, 0.72), hullMat);
    upperCowling.position.set(0.1, 0.3, 0);
    bodyGroup.add(upperCowling);

    for (const side of [-1, 1]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.24, 0.26), metalMat);
      rib.position.set(-0.2, 0.1, side * 0.68);
      rib.rotation.y = side * -0.22;
      bodyGroup.add(rib);
    }

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.58), glassLensMat);
    visor.position.set(1.24, 0.22, 0);
    bodyGroup.add(visor);
  } else if (loadout.frameId === 'sic_heavy') {
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.58, 0.85, 16), hullMat);
    bodyGroup.add(core);

    const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.88, 2.24), armorMat);
    frontPlate.position.set(1.38, 0.05, 0);
    frontPlate.rotation.z = 0.22;
    bodyGroup.add(frontPlate);

    for (const side of [-1, 1]) {
      const sideSkirt = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.74, 0.36), armorMat);
      sideSkirt.position.set(0, -0.04, side * 1.5);
      sideSkirt.rotation.x = side * -0.2;
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.14, 0.12), lightMetalMat);
      bumper.position.set(0, 0.24, side * 1.66);
      bodyGroup.add(sideSkirt, bumper);
    }

    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.94, 0.38, 16), metalMat);
    turret.position.set(0.15, 0.55, 0);
    bodyGroup.add(turret);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 1.08), glassLensMat);
    visor.position.set(1.52, 0.26, 0);
    bodyGroup.add(visor);
  } else if (loadout.frameId === 'stealth_comp') {
    const stealthMat = makeMat(isPlayer ? 0x141e2c : 0x33121c, {
      roughness: 0.48,
      metalness: 0.42,
      texSet: textures.carbonWeave,
      bumpScale: 0.035,
    });
    bodyMaterials.push(stealthMat);
    const spine = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.36, 0.86), stealthMat);
    bodyGroup.add(spine);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.56, 1.5, 4), stealthMat);
    nose.rotation.z = -Math.PI / 2;
    nose.rotation.x = Math.PI / 4;
    nose.position.set(1.56, 0, 0);
    bodyGroup.add(nose);

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.12, 0.82), carbonMat);
      wing.position.set(-0.2, 0, side * 0.78);
      wing.rotation.y = side * -0.42;
      bodyGroup.add(wing);
    }

    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.46), glassLensMat);
    slit.position.set(1.4, 0.16, 0);
    bodyGroup.add(slit);
  } else if (loadout.frameId === 'gyro_frame') {
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.14, 0.72, 20), hullMat);
    bodyGroup.add(core);

    const gyroRing = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.14, 12, 32), lightMetalMat);
    gyroRing.rotation.x = Math.PI / 2;
    bodyGroup.add(gyroRing);

    const innerGimbal = new THREE.Mesh(new THREE.TorusGeometry(1.24, 0.075, 10, 28), accentMat);
    innerGimbal.rotation.x = Math.PI / 2;
    innerGimbal.position.y = 0.24;
    bodyGroup.add(innerGimbal);
    rotorMeshes.push(innerGimbal);

    const frontMount = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.44, 0.88), armorMat);
    frontMount.position.set(0.95, 0.05, 0);
    bodyGroup.add(frontMount);
  } else if (loadout.frameId === 'orbital_ti') {
    const tiMat = makeMat(isPlayer ? 0x8ea2b8 : 0x994a58, {
      roughness: 0.22,
      metalness: 0.84,
      texSet: textures.armorMetal,
      bumpScale: 0.03,
      envMapIntensity: 1.6,
    });
    bodyMaterials.push(tiMat);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.26, 1.36, 0.76, 16), tiMat);
    bodyGroup.add(core);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.54, 1.24), armorMat);
    nose.position.set(0.95, 0.04, 0);
    bodyGroup.add(nose);

    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.48, 0.18), accentMat);
      panel.position.set(-0.15, 0.12, side * 1.4);
      panel.rotation.x = side * -0.3;
      bodyGroup.add(panel);
    }

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.9), glassLensMat);
    visor.position.set(1.48, 0.16, 0);
    bodyGroup.add(visor);
  } else {
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.28, 0.68, 12), hullMat);
    bodyGroup.add(core);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.48, 1.15), armorMat);
    nose.position.set(0.85, 0, 0);
    bodyGroup.add(nose);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.8), accentMat);
    visor.position.set(1.36, 0.12, 0);
    bodyGroup.add(visor);
  }

  // 航空機航法灯（左舷赤／右舷緑ストロボ）
  for (const side of [-1, 1]) {
    const navMat = new THREE.MeshBasicMaterial({ color: side < 0 ? 0xef4444 : 0x22c55e });
    navStrobeMaterials.push(navMat);
    const navBulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), navMat);
    navBulb.position.set(0.3, 0.36, side * 1.25);
    navBulb.userData.noShadow = true;
    bodyGroup.add(navBulb);
  }

  // =====================================
  // 2. モーター駆動コア＋プロペラ／ノズル（7×6組合せ対応）
  // =====================================
  const motorDef = MOTORS[loadout.motorId];
  const motorAccentMat = makeMat(motorDef.accentHex, {
    emissive: motorDef.accentHex,
    emissiveIntensity: 0.72,
    roughness: 0.28,
    metalness: 0.65,
  });
  const plumeColor = isPlayer ? motorDef.plumeColor : 0xfb7185;
  const thrustPlumes: THREE.Mesh[] = [];
  const rcsLeftPlumes: THREE.Mesh[] = [];
  const rcsRightPlumes: THREE.Mesh[] = [];

  // モーター駆動機関コア（機体後部・下部に反映）
  if (loadout.motorId === 'micro_turboshaft') {
    for (const side of [-1, 1]) {
      const turb = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 1.15, 14), metalMat);
      turb.rotation.z = Math.PI / 2;
      turb.position.set(-0.85, -0.18, side * 0.76);
      const glow = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.05, 8, 18), motorAccentMat);
      glow.rotation.y = Math.PI / 2;
      glow.position.set(-1.42, -0.18, side * 0.76);
      bodyGroup.add(turb, glow);
    }
  } else if (loadout.motorId === 'pde_combustor') {
    for (const side of [-1, 1]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.4, 14), armorMat);
      tube.rotation.z = Math.PI / 2;
      tube.position.set(-0.92, -0.15, side * 0.82);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.055, 8, 18), motorAccentMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(-1.32, -0.15, side * 0.82);
      bodyGroup.add(tube, ring);
    }
  } else if (loadout.motorId === 'axial_flux') {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.22, 18), copperMat);
    drum.position.set(-0.2, -0.36, 0);
    bodyGroup.add(drum);
  } else if (loadout.motorId === 'hall_ion_core') {
    const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.08, 10, 24), motorAccentMat);
    coreRing.rotation.x = Math.PI / 2;
    coreRing.position.set(-0.25, -0.34, 0);
    bodyGroup.add(coreRing);
  }

  // プロペラ／ノズル配置
  if (loadout.propulsorId === 'ducted_quad_fan') {
    const coords: [number, number][] = [
      [0.85, -1.26],
      [0.85, 1.26],
      [-0.95, -1.28],
      [-0.95, 1.28],
    ];
    for (const [ax, az] of coords) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, Math.abs(az)), metalMat);
      arm.position.set(ax * 0.55, 0, az * 0.5);
      arm.rotation.y = ax > 0 ? (az > 0 ? -0.45 : 0.45) : az > 0 ? 0.45 : -0.45;
      bodyGroup.add(arm);

      const duct = new THREE.Mesh(
        new THREE.CylinderGeometry(0.44, 0.46, 0.36, 18, 1, true),
        metalMat,
      );
      duct.position.set(ax, 0.04, az);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.045, 8, 20), lightMetalMat);
      lip.rotation.x = Math.PI / 2;
      lip.position.set(ax, 0.22, az);

      const rotorHub = new THREE.Group();
      rotorHub.position.set(ax, 0.04, az);
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.03, 0.09), lightMetalMat);
        blade.rotation.y = (b * Math.PI) / 3;
        rotorHub.add(blade);
      }
      const stator = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.18, 12), motorAccentMat);
      rotorHub.add(stator);
      rotorMeshes.push(rotorHub);
      bodyGroup.add(duct, lip, rotorHub);

      const plume = makePlumeMesh(plumeColor, 0.18, 0.92);
      plume.position.set(ax - 0.36, 0, az);
      bodyGroup.add(plume);
      thrustPlumes.push(plume);
    }
  } else if (loadout.propulsorId === 'triblade_carbon') {
    const coords: [number, number][] = [
      [0.95, -1.34],
      [0.95, 1.34],
      [-1.02, -1.34],
      [-1.02, 1.34],
    ];
    for (const [ax, az] of coords) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, Math.abs(az) * 1.05), carbonMat);
      arm.position.set(ax * 0.55, 0.02, az * 0.5);
      arm.rotation.y = ax > 0 ? (az > 0 ? -0.48 : 0.48) : az > 0 ? 0.48 : -0.48;
      const motorBell = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.24, 14), motorAccentMat);
      motorBell.position.set(ax, 0.08, az);

      const rotorHub = new THREE.Group();
      rotorHub.position.set(ax, 0.22, az);
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.024, 0.1), carbonMat);
        blade.rotation.y = (b * Math.PI * 2) / 3;
        blade.rotation.x = 0.22;
        rotorHub.add(blade);
      }
      rotorMeshes.push(rotorHub);
      bodyGroup.add(arm, motorBell, rotorHub);

      const plume = makePlumeMesh(plumeColor, 0.16, 0.98);
      plume.position.set(ax - 0.24, 0, az);
      bodyGroup.add(plume);
      thrustPlumes.push(plume);
    }
  } else if (loadout.propulsorId === 'coaxial_contra') {
    for (const side of [-1, 1]) {
      const boom = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 1.48), armorMat);
      boom.position.set(-0.1, 0.04, side * 0.78);
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.58, 16), metalMat);
      pod.position.set(-0.1, 0.04, side * 1.46);
      const motorRing = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.05, 8, 18), motorAccentMat);
      motorRing.rotation.x = Math.PI / 2;
      motorRing.position.set(-0.1, 0.04, side * 1.46);

      const topHub = new THREE.Group();
      topHub.position.set(-0.1, 0.38, side * 1.46);
      const botHub = new THREE.Group();
      botHub.position.set(-0.1, -0.3, side * 1.46);
      botHub.userData.reverseSpin = true;
      for (let b = 0; b < 2; b++) {
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.03, 0.11), lightMetalMat);
        b1.rotation.y = (b * Math.PI) / 2;
        topHub.add(b1);
        const b2 = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.03, 0.11), carbonMat);
        b2.rotation.y = (b * Math.PI) / 2 + 0.4;
        botHub.add(b2);
      }
      rotorMeshes.push(topHub, botHub);
      bodyGroup.add(boom, pod, motorRing, topHub, botHub);

      const plume = makePlumeMesh(plumeColor, 0.24, 1.18);
      plume.position.set(-0.55, 0.04, side * 1.46);
      bodyGroup.add(plume);
      thrustPlumes.push(plume);
    }
  } else if (loadout.propulsorId === 'impeller_rcs_pack') {
    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.52, 0.64), armorMat);
      pod.position.set(-0.25, 0.05, side * 1.4);
      const intake = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.24, 16), motorAccentMat);
      intake.rotation.z = Math.PI / 2;
      intake.position.set(0.54, 0.05, side * 1.4);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 8, 18), lightMetalMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(0.64, 0.05, side * 1.4);
      bodyGroup.add(pod, intake, ring);

      const plume = makePlumeMesh(plumeColor, 0.25, 1.28);
      plume.position.set(-1.02, 0.05, side * 1.4);
      bodyGroup.add(plume);
      thrustPlumes.push(plume);

      for (const nx of [0.9, -0.85]) {
        const nozzle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.24), lightMetalMat);
        nozzle.position.set(nx, 0.1, side * 1.68);
        bodyGroup.add(nozzle);

        const rcs = makeRcsPlumeMesh(side);
        rcs.position.set(nx, 0.1, side * 1.74);
        bodyGroup.add(rcs);
        if (side < 0) rcsLeftPlumes.push(rcs);
        else rcsRightPlumes.push(rcs);
      }
    }
  } else if (loadout.propulsorId === 'vector_nozzle_3d') {
    for (const side of [-1, 1]) {
      const housing = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.44, 0.58), metalMat);
      housing.position.set(-0.35, 0.06, side * 1.34);
      const vectorTip = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.34, 0.52, 14),
        lightMetalMat,
      );
      vectorTip.rotation.z = Math.PI / 2;
      vectorTip.rotation.y = side * 0.18;
      vectorTip.position.set(-1.16, 0.06, side * 1.34);
      const glow = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.045, 8, 18), motorAccentMat);
      glow.rotation.y = Math.PI / 2;
      glow.position.set(-1.38, 0.06, side * 1.34);
      bodyGroup.add(housing, vectorTip, glow);

      const plume = makePlumeMesh(plumeColor, 0.24, 1.38);
      plume.position.set(-1.42, 0.06, side * 1.34);
      bodyGroup.add(plume);
      thrustPlumes.push(plume);

      for (const nx of [0.95, -0.75]) {
        const rcs = makeRcsPlumeMesh(side);
        rcs.position.set(nx, 0.12, side * 1.64);
        bodyGroup.add(rcs);
        if (side < 0) rcsLeftPlumes.push(rcs);
        else rcsRightPlumes.push(rcs);
      }
    }
  } else {
    // ion_grid_emitter
    const ionMat = makeMat(0x38bdf8, { emissive: 0x38bdf8, emissiveIntensity: 1.15 });
    for (const side of [-1, 1]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.24, 0.34), metalMat);
      pylon.position.set(-0.25, 0.06, side * 1.3);
      const gridRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.07, 10, 24), ionMat);
      gridRing.rotation.y = Math.PI / 2;
      gridRing.position.set(-0.94, 0.08, side * 1.3);
      bodyGroup.add(pylon, gridRing);

      const plume = makePlumeMesh(plumeColor, 0.24, 1.24);
      plume.position.set(-1.05, 0.08, side * 1.3);
      bodyGroup.add(plume);
      thrustPlumes.push(plume);
    }
  }

  if (rcsLeftPlumes.length === 0) {
    for (const side of [-1, 1]) {
      const rcs = makeRcsPlumeMesh(side);
      rcs.position.set(0.7, 0.12, side * 1.18);
      bodyGroup.add(rcs);
      if (side < 0) rcsLeftPlumes.push(rcs);
      else rcsRightPlumes.push(rcs);
    }
  }

  // =====================================
  // 3. センサー・FCS（5種）＋ FC・ジャイロ（5種）
  // =====================================
  if (loadout.sensorId === 'eoir_std') {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), metalMat);
    ball.position.set(0.92, -0.34, 0);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.12, 14), glassLensMat);
    lens.rotation.z = Math.PI / 2;
    lens.position.set(1.1, -0.34, 0);
    bodyGroup.add(ball, lens);
  } else if (loadout.sensorId === 'flir_wide') {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.24, 0.54), metalMat);
    pod.position.set(0.82, -0.34, 0);
    const flirLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.14, 14),
      makeMat(0xf59e0b, { emissive: 0xf59e0b, emissiveIntensity: 0.75, roughness: 0.1 }),
    );
    flirLens.rotation.z = Math.PI / 2;
    flirLens.position.set(1.06, -0.34, 0);
    bodyGroup.add(pod, flirLens);
  } else if (loadout.sensorId === 'aesa_radar') {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.34, 10), metalMat);
    mast.position.set(0.22, 0.56, 0);
    const radome = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.12, 8), armorMat);
    radome.position.set(0.22, 0.74, 0);
    const edge = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.035, 8, 16), accentMat);
    edge.rotation.x = Math.PI / 2;
    edge.position.set(0.22, 0.74, 0);
    bodyGroup.add(mast, radome, edge);
  } else if (loadout.sensorId === 'laser_designator') {
    const turret = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 14), armorMat);
    turret.position.set(0.95, -0.36, 0);
    const greenLaser = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.18, 12),
      makeMat(0x34d399, { emissive: 0x34d399, emissiveIntensity: 1.3 }),
    );
    greenLaser.rotation.z = Math.PI / 2;
    greenLaser.position.set(1.2, -0.36, 0.1);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.16, 14), glassLensMat);
    lens.rotation.z = Math.PI / 2;
    lens.position.set(1.2, -0.36, -0.08);
    bodyGroup.add(turret, greenLaser, lens);
  } else {
    // neural_fcs
    const radome = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.16, 12), metalMat);
    radome.position.set(0.25, 0.68, 0);
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.04, 8, 20), accentMat);
    crown.rotation.x = Math.PI / 2;
    crown.position.set(0.25, 0.72, 0);
    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 12), glassLensMat);
    chin.position.set(0.98, -0.35, 0);
    bodyGroup.add(radome, crown, chin);
  }

  // FC・ジャイロ（背面の姿勢制御アビオニクス）
  if (loadout.avionicsId === 'cmg_stabilizer') {
    const cmgRing = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.06, 8, 22), copperMat);
    cmgRing.rotation.x = Math.PI / 2;
    cmgRing.position.set(0.05, 0.52, 0);
    rotorMeshes.push(cmgRing);
    bodyGroup.add(cmgRing);
  } else if (loadout.avionicsId === 'neural_fbw' || loadout.avionicsId === 'ring_laser_gyro') {
    for (const side of [-1, 1]) {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.58, 8), lightMetalMat);
      ant.position.set(-0.32, 0.74, side * 0.36);
      ant.rotation.z = 0.25;
      bodyGroup.add(ant);
    }
  }

  // =====================================
  // 4. バッテリー電源（5種）＋ 冷却装置（5種）
  // =====================================
  if (loadout.batteryId === 'flywheel_sc_pwr') {
    const scMat = makeMat(0x22d3ee, { emissive: 0x22d3ee, emissiveIntensity: 0.78, roughness: 0.2 });
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.28, 22), metalMat);
    drum.position.set(-0.48, 0.48, 0);
    const glowRing = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.07, 10, 26), scMat);
    glowRing.rotation.x = Math.PI / 2;
    glowRing.position.set(-0.48, 0.64, 0);
    rotorMeshes.push(glowRing);
    bodyGroup.add(drum, glowRing);
  } else if (loadout.batteryId === 'fuel_cell_hb') {
    const tankMat = makeMat(0x0f766e, { roughness: 0.32, metalness: 0.6 });
    for (const side of [-1, 1]) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.15, 16), tankMat);
      tank.rotation.z = Math.PI / 2;
      tank.position.set(-0.56, 0.46, side * 0.44);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 10), lightMetalMat);
      cap.position.set(-1.14, 0.46, side * 0.44);
      bodyGroup.add(tank, cap);
    }
  } else if (loadout.batteryId === 'supercap_burst') {
    for (const side of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.9, 14), lightMetalMat);
      cap.rotation.z = Math.PI / 2;
      cap.position.set(-0.52, 0.44, side * 0.42);
      bodyGroup.add(cap);
    }
  } else {
    const cellColor = loadout.batteryId === 'high_c_lipo' ? 0x3b82f6 : 0x475569;
    const cellMat = makeMat(cellColor, { roughness: 0.4, metalness: 0.55 });
    for (const side of [-1, 1]) {
      const cell = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.28, 0.38), cellMat);
      cell.position.set(-0.55, 0.42, side * 0.36);
      bodyGroup.add(cell);
    }
  }

  // 冷却ユニット（熱量に応じて発光）
  if (loadout.coolingId === 'phase_radiator_wing') {
    const radMat = makeMat(0x38bdf8, { emissive: 0x0284c7, emissiveIntensity: 0.55, roughness: 0.22 });
    thermalMaterials.push(radMat);
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.08, 0.78), radMat);
      wing.position.set(-0.76, 0.62, side * 0.96);
      wing.rotation.x = side * 0.34;
      bodyGroup.add(wing);
    }
  } else if (loadout.coolingId === 'pcm_thermal_sink') {
    const finMat = makeMat(0x78889b, { roughness: 0.3, metalness: 0.82 });
    thermalMaterials.push(finMat);
    for (let i = -2; i <= 2; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.42, 0.06), finMat);
      fin.position.set(-0.92, 0.52, i * 0.22);
      bodyGroup.add(fin);
    }
  } else if (loadout.coolingId === 'micro_liquid_loop') {
    const coolantMat = makeMat(0x0284c7, { emissive: 0x0ea5e9, emissiveIntensity: 0.5, roughness: 0.22 });
    thermalMaterials.push(coolantMat);
    for (const side of [-1, 1]) {
      const rad = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.34, 0.28), coolantMat);
      rad.position.set(-1.08, 0.42, side * 0.54);
      bodyGroup.add(rad);
    }
  } else if (loadout.coolingId === 'cu_vapor_chamber') {
    const cuSink = makeMat(0xd97706, { roughness: 0.26, metalness: 0.86 });
    thermalMaterials.push(cuSink);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.14, 0.94), cuSink);
    plate.position.set(-0.78, 0.58, 0);
    bodyGroup.add(plate);
  } else {
    const heatMat = makeMat(0x64748b, { roughness: 0.38, metalness: 0.75 });
    thermalMaterials.push(heatMat);
    for (const side of [-1, 1]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.82, 12), heatMat);
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(-0.68, 0.58, side * 0.36);
      bodyGroup.add(pipe);
    }
  }

  // =====================================
  // 5. 各国無人機 16種武装ユニット（後座対応）
  // =====================================
  const weaponGroup = new THREE.Group();
  const baseWeaponX = loadout.frameId === 'sic_heavy' ? 0.55 : 0.35;
  weaponGroup.position.set(baseWeaponX, 0.22, 0);
  bodyGroup.add(weaponGroup);

  const weaponDef = WEAPONS[loadout.weaponId];
  const weaponAccent = new THREE.Color(weaponDef.color).getHex();
  const wGlowMat = makeMat(weaponAccent, {
    emissive: weaponAccent,
    emissiveIntensity: 1.05,
  });

  let muzzleX = 1.9;
  switch (loadout.weaponId) {
    case 'autocannon_20': {
      const shroud = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.28, 0.36), metalMat);
      shroud.position.set(0.65, 0, 0);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 1.34, 14), lightMetalMat);
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(1.26, 0, 0);
      const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.2, 12), metalMat);
      muzzleBrake.rotation.z = Math.PI / 2;
      muzzleBrake.position.set(1.86, 0, 0);
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.28), armorMat);
      mag.position.set(0.55, 0, 0.34);
      weaponGroup.add(shroud, barrel, muzzleBrake, mag);
      muzzleX = 1.98;
      break;
    }
    case 'burst_127': {
      const receiver = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.26, 0.3), metalMat);
      receiver.position.set(0.6, 0, 0);
      const longBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 1.84, 14), lightMetalMat);
      longBarrel.rotation.z = Math.PI / 2;
      longBarrel.position.set(1.48, 0, 0);
      const optic = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, 0.16), wGlowMat);
      optic.position.set(0.75, 0.2, 0);
      weaponGroup.add(receiver, longBarrel, optic);
      muzzleX = 2.42;
      break;
    }
    case 'gau19_rotary': {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.56, 14), armorMat);
      drum.rotation.z = Math.PI / 2;
      drum.position.set(0.58, 0, 0);
      const cluster = new THREE.Group();
      cluster.position.set(1.45, 0, 0);
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3;
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.5, 10), lightMetalMat);
        b.rotation.z = Math.PI / 2;
        b.position.set(0, Math.sin(a) * 0.1, Math.cos(a) * 0.1);
        cluster.add(b);
      }
      const clampRing = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 14), wGlowMat);
      clampRing.rotation.z = Math.PI / 2;
      clampRing.position.set(0.45, 0, 0);
      cluster.add(clampRing);
      weaponGroup.add(drum, cluster);
      muzzleX = 2.25;
      break;
    }
    case 'flechette_pod': {
      const housing = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.42, 0.72), armorMat);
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
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.74, 12), lightMetalMat);
        tube.rotation.z = Math.PI / 2;
        tube.position.set(1.26, oy, oz);
        weaponGroup.add(tube);
      }
      muzzleX = 1.68;
      break;
    }
    case 'airburst_30': {
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.34, 0.42), armorMat);
      body.position.set(0.62, 0, 0);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.44, 14), lightMetalMat);
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(1.36, 0, 0);
      const progRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.045, 8, 16), wGlowMat);
      progRing.rotation.y = Math.PI / 2;
      progRing.position.set(1.98, 0, 0);
      weaponGroup.add(body, barrel, progRing);
      muzzleX = 2.15;
      break;
    }
    case 'fpv_bomblet': {
      for (const side of [-1, 1]) {
        const rack = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.24, 0.34), metalMat);
        rack.position.set(0.55, -0.14, side * 0.56);
        const bomb = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.68, 12), armorMat);
        bomb.rotation.z = Math.PI / 2;
        bomb.position.set(0.76, -0.24, side * 0.56);
        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.24, 10), wGlowMat);
        nose.rotation.z = -Math.PI / 2;
        nose.position.set(1.2, -0.24, side * 0.56);
        weaponGroup.add(rack, bomb, nose);
      }
      muzzleX = 1.38;
      break;
    }
    case 'apkws_rocket': {
      for (const side of [-1, 1]) {
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 1.18, 16), armorMat);
        pod.rotation.z = Math.PI / 2;
        pod.position.set(0.64, 0.08, side * 0.72);
        const face = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.08, 14), wGlowMat);
        face.rotation.z = Math.PI / 2;
        face.position.set(1.24, 0.08, side * 0.72);
        weaponGroup.add(pod, face);
      }
      muzzleX = 1.38;
      break;
    }
    case 'coilgun_35': {
      const breech = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.38, 0.56), metalMat);
      breech.position.set(0.45, 0, 0);
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.14, 0.12), lightMetalMat);
        rail.position.set(1.38, 0, side * 0.18);
        weaponGroup.add(rail);
      }
      for (let c = 0; c < 4; c++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.05, 8, 18), wGlowMat);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(0.85 + c * 0.42, 0, 0);
        weaponGroup.add(ring);
      }
      muzzleX = 2.5;
      break;
    }
    case 'mam_l_glide': {
      for (const side of [-1, 1]) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.12, 0.24), metalMat);
        pylon.position.set(0.52, 0.04, side * 0.68);
        const munition = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.24, 14), lightMetalMat);
        munition.rotation.z = Math.PI / 2;
        munition.position.set(0.82, -0.1, side * 0.68);
        const seeker = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), wGlowMat);
        seeker.position.set(1.44, -0.1, side * 0.68);
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.34), armorMat);
        fin.position.set(0.32, -0.1, side * 0.68);
        weaponGroup.add(pylon, munition, seeker, fin);
      }
      muzzleX = 1.56;
      break;
    }
    case 'lancet_loiter': {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.14, 0.28), metalMat);
      rail.position.set(0.55, 0.32, 0);
      const subBody = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 12), armorMat);
      subBody.rotation.z = Math.PI / 2;
      subBody.position.set(0.78, 0.48, 0);
      const xWing1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.64, 0.05), wGlowMat);
      xWing1.rotation.x = Math.PI / 4;
      xWing1.position.set(0.85, 0.48, 0);
      const xWing2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.64, 0.05), wGlowMat);
      xWing2.rotation.x = -Math.PI / 4;
      xWing2.position.set(0.85, 0.48, 0);
      weaponGroup.add(rail, subBody, xWing1, xWing2);
      muzzleX = 1.42;
      break;
    }
    case 'ba7_tandem': {
      for (const side of [-1, 1]) {
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.56, 14), metalMat);
        tube.rotation.z = Math.PI / 2;
        tube.position.set(0.75, 0.12, side * 0.68);
        const warhead = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 12), wGlowMat);
        warhead.rotation.z = -Math.PI / 2;
        warhead.position.set(1.64, 0.12, side * 0.68);
        weaponGroup.add(tube, warhead);
      }
      muzzleX = 1.82;
      break;
    }
    case 'brimstone_salvo': {
      for (const side of [-1, 1]) {
        const rack = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.24, 0.56), armorMat);
        rack.position.set(0.58, 0.12, side * 0.72);
        weaponGroup.add(rack);
        for (const dz of [-0.14, 0.14]) {
          const m = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 1.32, 12), lightMetalMat);
          m.rotation.z = Math.PI / 2;
          m.position.set(0.85, 0.08, side * 0.72 + dz);
          const dome = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), wGlowMat);
          dome.position.set(1.52, 0.08, side * 0.72 + dz);
          weaponGroup.add(m, dome);
        }
      }
      muzzleX = 1.66;
      break;
    }
    case 'spike_nlos': {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.42, 0.54), armorMat);
      box.position.set(0.64, 0.22, 0);
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.38), wGlowMat);
      lens.position.set(1.36, 0.22, 0);
      weaponGroup.add(box, lens);
      muzzleX = 1.5;
      break;
    }
    case 'pulse_laser': {
      const emitterBody = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.32, 0.38), armorMat);
      emitterBody.position.set(0.68, 0, 0);
      const lensBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.38, 16), lightMetalMat);
      lensBarrel.rotation.z = Math.PI / 2;
      lensBarrel.position.set(1.32, 0, 0);
      const focusLens = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.18, 16), wGlowMat);
      focusLens.rotation.z = Math.PI / 2;
      focusLens.position.set(2.04, 0, 0);
      const sideCell = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.14, 0.56), wGlowMat);
      sideCell.position.set(0.82, 0.16, 0);
      weaponGroup.add(emitterBody, lensBarrel, focusLens, sideCell);
      muzzleX = 2.2;
      break;
    }
    case 'ew_hpm_emitter': {
      const gen = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.38, 0.52), metalMat);
      gen.position.set(0.55, 0.08, 0);
      const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.18, 0.34, 18), lightMetalMat);
      dish.rotation.z = -Math.PI / 2;
      dish.position.set(1.26, 0.08, 0);
      const emitter = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.06, 10, 22), wGlowMat);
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
        const pod = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.36, 0.42), armorMat);
        pod.position.set(0.45, 0.18, side * 0.64);
        weaponGroup.add(pod);
        for (const tz of [-0.1, 0.1]) {
          const warhead = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.24, 10), wGlowMat);
          warhead.rotation.z = -Math.PI / 2;
          warhead.position.set(1.06, 0.18, side * 0.64 + tz);
          weaponGroup.add(warhead);
        }
      }
      muzzleX = 1.28;
      break;
    }
  }

  // マズルフラッシュ発光体
  const muzzleGeo = new THREE.OctahedronGeometry(0.42, 1);
  const muzzleMat = new THREE.MeshBasicMaterial({
    color: weaponAccent,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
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

  // 高度に応じて接地影のサイズと濃さを自然に減衰
  const altFade = Math.max(0.16, 1 - Math.max(0, altY - 2.0) * 0.032);
  rig.shadowDisc.scale.setScalar(0.55 + altFade * 0.45);
  (rig.shadowDisc.material as THREE.MeshBasicMaterial).opacity = 0.45 * altFade;

  // ローター＆フライホイール＆CMG高速回転
  const rotorSpeed = 16 + v.thrustIntensity * 18 + (v.boostIntensity ?? 0) * 16;
  for (const r of rig.rotorMeshes) {
    const sign = r.userData?.reverseSpin ? -1 : 1;
    r.rotation.y = v.elapsed * rotorSpeed * sign;
  }

  // 航空機航法灯ストロボ点滅
  const strobeOn =
    v.elapsed % 1.2 < 0.14 || (v.elapsed % 1.2 > 0.22 && v.elapsed % 1.2 < 0.32);
  for (let i = 0; i < rig.navStrobeMaterials.length; i++) {
    rig.navStrobeMaterials[i].color.setHex(
      i === 0
        ? strobeOn
          ? 0xff5252
          : 0x5c1919
        : strobeOn
          ? 0x4ade80
          : 0x14532d,
    );
  }

  rig.weaponGroup.position.x = rig.baseWeaponX - v.recoilAnim * 0.3;

  const muzzleMat = rig.muzzleFlash.material as THREE.MeshBasicMaterial;
  if (v.muzzleFlash > 0) {
    const s = 0.85 + Math.random() * 0.75;
    rig.muzzleFlash.scale.set(s * 1.5, s, s);
    muzzleMat.opacity = 0.92;
  } else {
    muzzleMat.opacity = 0;
  }

  const boostVal = v.boostIntensity ?? 0;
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
    mat.opacity = 0.32 + Math.min(0.68, (v.thrustIntensity + boostVal) * 0.65 * boost);
    if (v.cooling) {
      mat.color.setHex(0x93c5fd);
    } else if (boostVal > 0.35 || v.overdrive) {
      mat.color.setHex(0xf59e0b);
    } else {
      mat.color.setHex((plume.userData.baseColor as number) ?? 0x22d3ee);
    }
  }

  for (const rcs of rig.rcsLeftPlumes) {
    const mat = rcs.material as THREE.MeshBasicMaterial;
    mat.opacity = v.rcsLeftPulse * 0.85;
    rcs.scale.setScalar(0.5 + v.rcsLeftPulse * 0.8);
  }
  for (const rcs of rig.rcsRightPlumes) {
    const mat = rcs.material as THREE.MeshBasicMaterial;
    mat.opacity = v.rcsRightPulse * 0.85;
    rcs.scale.setScalar(0.5 + v.rcsRightPulse * 0.8);
  }

  const glow = v.overheated ? 1.0 : Math.max(0, (v.heatRatio - 0.45) / 0.55) * 0.78;
  for (const tMat of rig.thermalMaterials) {
    if (v.cooling) {
      tMat.emissive.setHex(0x38bdf8);
      tMat.emissiveIntensity = 0.6;
    } else if (glow > 0.05) {
      tMat.emissive.setHex(v.overheated ? 0xef4444 : 0xf97316);
      tMat.emissiveIntensity = glow;
    } else {
      tMat.emissive.setHex(0x000000);
      tMat.emissiveIntensity = 0;
    }
  }

  for (const bMat of rig.bodyMaterials) {
    if (v.hitFlash > 0) {
      bMat.emissive.setHex(0xf8fafc);
      bMat.emissiveIntensity = 0.85;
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
