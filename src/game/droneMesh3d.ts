import * as THREE from 'three';
import { WEAPONS } from '../data/parts';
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
  thermalMaterials: THREE.MeshStandardMaterial[];
  bodyMaterials: THREE.MeshStandardMaterial[];
  aimCone: THREE.Mesh | null;
  baseWeaponX: number;
  baseHoverY: number;
}

export interface DroneVisualUpdate {
  worldX: number;
  worldZ: number;
  angle: number;
  pitch: number;
  roll: number;
  recoilAnim: number;
  muzzleFlash: number;
  hitFlash: number;
  thrustIntensity: number;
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
  const segments = 10;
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
  } = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.55,
    metalness: options.metalness ?? 0.35,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
    flatShading: true,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    side: options.side ?? THREE.FrontSide,
  });
}

function makePlumeMesh(color: number, radius: number, length: number): THREE.Mesh {
  const geo = new THREE.ConeGeometry(radius, length, 6);
  // Cone先端を -X 方向へ倒す（後向き噴射）
  geo.rotateZ(Math.PI / 2);
  geo.translate(-length * 0.5, 0, 0);
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.baseColor = color;
  return mesh;
}

function makeRcsPlumeMesh(sideSign: number): THREE.Mesh {
  const geo = new THREE.ConeGeometry(0.11, 0.55, 5);
  // sideSign = -1 -> -Z（左方噴射）, +1 -> +Z（右方噴射）
  geo.rotateX(sideSign > 0 ? Math.PI / 2 : -Math.PI / 2);
  geo.translate(0, 0, sideSign * 0.28);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  return new THREE.Mesh(geo, mat);
}

export function buildDroneModel3D(
  loadout: Loadout,
  team: Team,
  options: { includeAimCone?: boolean } = {},
): DroneMeshRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.rotation.order = 'YXZ';
  const baseHoverY = 1.45;
  bodyGroup.position.y = baseHoverY;
  root.add(bodyGroup);

  const isPlayer = team === 'player';
  const hullColor = isPlayer ? 0x1e3a4c : 0x451a24;
  const accentColor = isPlayer ? 0x22d3ee : 0xfb7185;
  const darkMetalColor = 0x1e293b;
  const lightMetalColor = 0x64748b;

  const hullMat = makeMat(hullColor, { roughness: 0.45, metalness: 0.45 });
  const armorMat = makeMat(isPlayer ? 0x334155 : 0x4c1d28, {
    roughness: 0.6,
    metalness: 0.35,
  });
  const metalMat = makeMat(darkMetalColor, { roughness: 0.5, metalness: 0.6 });
  const lightMetalMat = makeMat(lightMetalColor, { roughness: 0.4, metalness: 0.65 });
  const accentMat = makeMat(accentColor, {
    emissive: accentColor,
    emissiveIntensity: 0.75,
    roughness: 0.3,
  });

  const bodyMaterials: THREE.MeshStandardMaterial[] = [hullMat, armorMat];
  const thermalMaterials: THREE.MeshStandardMaterial[] = [];

  // 接地影ディスク（シャドウマップ不要で超軽量）
  const shadowRadiusMap: Record<Loadout['frameId'], number> = {
    stealth_comp: 1.38,
    cfrp_light: 1.55,
    alli_std: 1.8,
    gyro_frame: 1.92,
    orbital_ti: 1.98,
    sic_heavy: 2.15,
  };
  const shadowRadius = shadowRadiusMap[loadout.frameId];
  const shadowGeo = new THREE.CircleGeometry(shadowRadius, 16);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x020617,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.04;
  root.add(shadowDisc);

  // =====================================
  // 1. フレーム（機体中心骨格）
  // =====================================
  if (loadout.frameId === 'cfrp_light') {
    // 細身のCFRPデルタ骨格
    const core = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.52, 1.05), hullMat);
    bodyGroup.add(core);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.25, 4), armorMat);
    nose.rotation.z = -Math.PI / 2;
    nose.rotation.x = Math.PI / 4;
    nose.position.set(1.45, 0, 0);
    bodyGroup.add(nose);

    const ribLeft = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.25, 0.28), metalMat);
    ribLeft.position.set(-0.2, 0.12, -0.68);
    ribLeft.rotation.y = 0.22;
    const ribRight = ribLeft.clone();
    ribRight.position.z = 0.68;
    ribRight.rotation.y = -0.22;
    bodyGroup.add(ribLeft, ribRight);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.56), accentMat);
    visor.position.set(1.2, 0.22, 0);
    bodyGroup.add(visor);
  } else if (loadout.frameId === 'sic_heavy') {
    // 重装8角フレーム＋傾斜セラミック装甲
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.58, 0.85, 8), hullMat);
    bodyGroup.add(core);

    const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.86, 2.2), armorMat);
    frontPlate.position.set(1.38, 0.05, 0);
    frontPlate.rotation.z = 0.22;
    bodyGroup.add(frontPlate);

    for (const side of [-1, 1]) {
      const sideSkirt = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.72, 0.36), armorMat);
      sideSkirt.position.set(0, -0.04, side * 1.48);
      sideSkirt.rotation.x = side * -0.2;
      bodyGroup.add(sideSkirt);
    }

    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.92, 0.38, 8), metalMat);
    turret.position.set(0.15, 0.55, 0);
    bodyGroup.add(turret);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 1.05), accentMat);
    visor.position.set(1.52, 0.26, 0);
    bodyGroup.add(visor);
  } else if (loadout.frameId === 'stealth_comp') {
    // 鋭角マット黒ステルス楔形ボディ
    const stealthMat = makeMat(isPlayer ? 0x0f172a : 0x2b1018, {
      roughness: 0.72,
      metalness: 0.25,
    });
    bodyMaterials.push(stealthMat);
    const spine = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.36, 0.84), stealthMat);
    bodyGroup.add(spine);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.45, 3), stealthMat);
    nose.rotation.z = -Math.PI / 2;
    nose.rotation.x = Math.PI / 6;
    nose.position.set(1.55, 0, 0);
    bodyGroup.add(nose);

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.14, 0.76), armorMat);
      wing.position.set(-0.2, 0, side * 0.75);
      wing.rotation.y = side * -0.42;
      bodyGroup.add(wing);
    }

    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.44), accentMat);
    slit.position.set(1.38, 0.16, 0);
    bodyGroup.add(slit);
  } else if (loadout.frameId === 'gyro_frame') {
    // 外周ジンバルリング付きジャイロ安定フレーム
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.12, 0.72, 8), hullMat);
    bodyGroup.add(core);

    const gyroRing = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.14, 6, 16), lightMetalMat);
    gyroRing.rotation.x = Math.PI / 2;
    bodyGroup.add(gyroRing);

    const innerGymbal = new THREE.Mesh(new THREE.TorusGeometry(1.24, 0.08, 6, 12), accentMat);
    innerGymbal.rotation.x = Math.PI / 2;
    innerGymbal.position.y = 0.24;
    bodyGroup.add(innerGymbal);

    const frontMount = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.44, 0.86), armorMat);
    frontMount.position.set(0.95, 0.05, 0);
    bodyGroup.add(frontMount);
  } else if (loadout.frameId === 'orbital_ti') {
    // 銀チタン格子＋側面放熱パネルの上位汎用機
    const tiMat = makeMat(isPlayer ? 0x64748b : 0x7c3b46, {
      roughness: 0.32,
      metalness: 0.72,
    });
    bodyMaterials.push(tiMat);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.26, 1.36, 0.76, 6), tiMat);
    bodyGroup.add(core);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.54, 1.24), armorMat);
    nose.position.set(0.95, 0.04, 0);
    bodyGroup.add(nose);

    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.48, 0.2), accentMat);
      panel.position.set(-0.15, 0.12, side * 1.38);
      panel.rotation.x = side * -0.3;
      bodyGroup.add(panel);
    }

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.88), accentMat);
    visor.position.set(1.48, 0.16, 0);
    bodyGroup.add(visor);
  } else {
    // Al-Li 汎用6角標準フレーム
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.28, 0.68, 6), hullMat);
    bodyGroup.add(core);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.48, 1.15), armorMat);
    nose.position.set(0.85, 0, 0);
    bodyGroup.add(nose);

    const sensorDome = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.3, 0.72), metalMat);
    sensorDome.position.set(0.35, 0.45, 0);
    bodyGroup.add(sensorDome);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.78), accentMat);
    visor.position.set(1.34, 0.12, 0);
    bodyGroup.add(visor);
  }

  // =====================================
  // 2. 推進ユニット
  // =====================================
  const thrustPlumes: THREE.Mesh[] = [];
  const rcsLeftPlumes: THREE.Mesh[] = [];
  const rcsRightPlumes: THREE.Mesh[] = [];
  const plumeColor =
    loadout.propulsionId === 'micro_turbine'
      ? 0xf59e0b
      : loadout.propulsionId === 'pulse_det'
        ? 0xf97316
        : loadout.propulsionId === 'ion_grid'
          ? 0x38bdf8
          : accentColor;

  if (loadout.propulsionId === 'ducted_quad') {
    const coords: [number, number][] = [
      [0.85, -1.22],
      [0.85, 1.22],
      [-0.95, -1.25],
      [-0.95, 1.25],
    ];
    for (const [ax, az] of coords) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, Math.abs(az)), metalMat);
      arm.position.set(ax * 0.55, 0, az * 0.5);
      arm.rotation.y = ax > 0 ? (az > 0 ? -0.45 : 0.45) : az > 0 ? 0.45 : -0.45;
      bodyGroup.add(arm);

      const duct = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.34, 8, 1, true), metalMat);
      duct.position.set(ax, 0.04, az);
      const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 8), accentMat);
      rotor.position.set(ax, 0.04, az);
      bodyGroup.add(duct, rotor);

      const plume = makePlumeMesh(plumeColor, 0.18, 0.85);
      plume.position.set(ax - 0.35, 0, az);
      bodyGroup.add(plume);
      thrustPlumes.push(plume);
    }
  } else if (loadout.propulsionId === 'impeller_rcs') {
    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.52, 0.62), armorMat);
      pod.position.set(-0.25, 0.05, side * 1.38);
      const intake = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.2, 8), accentMat);
      intake.rotation.z = Math.PI / 2;
      intake.position.set(0.52, 0.05, side * 1.38);
      bodyGroup.add(pod, intake);

      const plume = makePlumeMesh(plumeColor, 0.25, 1.15);
      plume.position.set(-0.98, 0.05, side * 1.38);
      bodyGroup.add(plume);
      thrustPlumes.push(plume);

      // 高出力RCSガスノズル（前後4箇所）
      for (const nx of [0.9, -0.85]) {
        const nozzle = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.22), lightMetalMat);
        nozzle.position.set(nx, 0.1, side * 1.65);
        bodyGroup.add(nozzle);

        const rcs = makeRcsPlumeMesh(side);
        rcs.position.set(nx, 0.1, side * 1.72);
        bodyGroup.add(rcs);
        if (side < 0) rcsLeftPlumes.push(rcs);
        else rcsRightPlumes.push(rcs);
      }
    }
  } else if (loadout.propulsionId === 'micro_turbine') {
    // micro_turbine
    for (const side of [-1, 1]) {
      const turbine = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.46, 1.75, 8), metalMat);
      turbine.rotation.z = Math.PI / 2;
      turbine.position.set(-0.45, 0.15, side * 1.24);
      const intakeRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.07, 6, 10), lightMetalMat);
      intakeRing.rotation.y = Math.PI / 2;
      intakeRing.position.set(0.44, 0.15, side * 1.24);
      const burnerGlow = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.22, 0.18, 8),
        makeMat(0xf59e0b, { emissive: 0xf59e0b, emissiveIntensity: 1.2 }),
      );
      burnerGlow.rotation.z = Math.PI / 2;
      burnerGlow.position.set(-1.32, 0.15, side * 1.24);
      bodyGroup.add(turbine, intakeRing, burnerGlow);

      const plume = makePlumeMesh(0xf59e0b, 0.28, 1.45);
      plume.position.set(-1.42, 0.15, side * 1.24);
      bodyGroup.add(plume);
      thrustPlumes.push(plume);
    }
  } else if (loadout.propulsionId === 'vector_nozzle') {
    // 推力偏向ベクターノズル＋大型RCS群
    for (const side of [-1, 1]) {
      const housing = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.44, 0.56), metalMat);
      housing.position.set(-0.35, 0.06, side * 1.32);
      const vectorTip = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.34, 0.48, 6),
        lightMetalMat,
      );
      vectorTip.rotation.z = Math.PI / 2;
      vectorTip.rotation.y = side * 0.18;
      vectorTip.position.set(-1.12, 0.06, side * 1.32);
      bodyGroup.add(housing, vectorTip);

      const plume = makePlumeMesh(plumeColor, 0.22, 1.15);
      plume.position.set(-1.35, 0.06, side * 1.32);
      bodyGroup.add(plume);
      thrustPlumes.push(plume);

      for (const nx of [0.95, -0.75]) {
        const rcs = makeRcsPlumeMesh(side);
        rcs.position.set(nx, 0.12, side * 1.62);
        bodyGroup.add(rcs);
        if (side < 0) rcsLeftPlumes.push(rcs);
        else rcsRightPlumes.push(rcs);
      }
    }
  } else if (loadout.propulsionId === 'pulse_det') {
    // パルスデトネーション大型爆轟管
    for (const side of [-1, 1]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 2.05, 8), armorMat);
      tube.rotation.z = Math.PI / 2;
      tube.position.set(-0.4, 0.12, side * 1.34);
      bodyGroup.add(tube);

      for (let r = 0; r < 3; r++) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(0.4, 0.06, 5, 8),
          makeMat(0xf97316, { emissive: 0xf97316, emissiveIntensity: 0.9 }),
        );
        ring.rotation.y = Math.PI / 2;
        ring.position.set(-1.1 + r * 0.48, 0.12, side * 1.34);
        bodyGroup.add(ring);
      }

      const plume = makePlumeMesh(0xf97316, 0.34, 1.75);
      plume.position.set(-1.45, 0.12, side * 1.34);
      bodyGroup.add(plume);
      thrustPlumes.push(plume);
    }
  } else if (loadout.propulsionId === 'ion_grid') {
    // イオングリッド静電加速リング
    const ionMat = makeMat(0x38bdf8, { emissive: 0x38bdf8, emissiveIntensity: 1.0 });
    for (const side of [-1, 1]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.24, 0.34), metalMat);
      pylon.position.set(-0.25, 0.06, side * 1.28);
      const gridRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.07, 6, 12), ionMat);
      gridRing.rotation.y = Math.PI / 2;
      gridRing.position.set(-0.92, 0.08, side * 1.28);
      bodyGroup.add(pylon, gridRing);

      const plume = makePlumeMesh(0x38bdf8, 0.24, 1.1);
      plume.position.set(-1.02, 0.08, side * 1.28);
      bodyGroup.add(plume);
      thrustPlumes.push(plume);
    }
  } else {
    // fallback micro_turbine
    for (const side of [-1, 1]) {
      const turbine = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.46, 1.75, 8), metalMat);
      turbine.rotation.z = Math.PI / 2;
      turbine.position.set(-0.45, 0.15, side * 1.24);
      bodyGroup.add(turbine);

      const plume = makePlumeMesh(0xf59e0b, 0.28, 1.45);
      plume.position.set(-1.42, 0.15, side * 1.24);
      bodyGroup.add(plume);
      thrustPlumes.push(plume);
    }
  }

  // 共通の微細RCS噴射ノズル（ducted_quad / micro_turbine でも旋回時に視認できるように）
  if (rcsLeftPlumes.length === 0) {
    for (const side of [-1, 1]) {
      const rcs = makeRcsPlumeMesh(side);
      rcs.position.set(0.7, 0.12, side * 1.15);
      bodyGroup.add(rcs);
      if (side < 0) rcsLeftPlumes.push(rcs);
      else rcsRightPlumes.push(rcs);
    }
  }

  // =====================================
  // 3. バッテリー／放熱ユニット
  // =====================================
  if (loadout.thermalId === 'solid_state') {
    const heatMat = makeMat(0x475569, { roughness: 0.45, metalness: 0.55 });
    thermalMaterials.push(heatMat);
    for (const side of [-1, 1]) {
      const cell = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.34, 0.44), heatMat);
      cell.position.set(-0.62, 0.44, side * 0.42);
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.85, 6), makeMat(0xd97706));
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(-0.62, 0.62, side * 0.42);
      bodyGroup.add(cell, pipe);
    }
  } else if (loadout.thermalId === 'cap_liquid') {
    const coolantMat = makeMat(0x0284c7, {
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });
    thermalMaterials.push(coolantMat);
    for (const side of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.95, 8), lightMetalMat);
      cap.rotation.z = Math.PI / 2;
      cap.position.set(-0.55, 0.46, side * 0.48);
      const rad = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.38, 0.32), coolantMat);
      rad.position.set(-1.12, 0.42, side * 0.48);
      bodyGroup.add(cap, rad);
    }
  } else if (loadout.thermalId === 'pcm_fin') {
    // pcm_fin
    const finMat = makeMat(0x64748b, { roughness: 0.4, metalness: 0.75 });
    thermalMaterials.push(finMat);
    const corePack = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.42, 1.0), metalMat);
    corePack.position.set(-0.68, 0.46, 0);
    bodyGroup.add(corePack);
    for (let i = -2; i <= 2; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.56, 0.08), finMat);
      fin.position.set(-0.7, 0.56, i * 0.24);
      bodyGroup.add(fin);
    }
  } else if (loadout.thermalId === 'fuel_cell') {
    const tankMat = makeMat(0x0f766e, { roughness: 0.4, metalness: 0.5 });
    thermalMaterials.push(tankMat);
    for (const side of [-1, 1]) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.25, 10), tankMat);
      tank.rotation.z = Math.PI / 2;
      tank.position.set(-0.62, 0.5, side * 0.46);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.27, 8, 6), lightMetalMat);
      cap.position.set(-1.24, 0.5, side * 0.46);
      bodyGroup.add(tank, cap);
    }
  } else if (loadout.thermalId === 'phase_radiator') {
    const radMat = makeMat(0x38bdf8, {
      emissive: 0x0284c7,
      emissiveIntensity: 0.55,
      roughness: 0.25,
    });
    thermalMaterials.push(radMat);
    const hub = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.34, 0.82), metalMat);
    hub.position.set(-0.68, 0.48, 0);
    bodyGroup.add(hub);
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 0.78), radMat);
      wing.position.set(-0.72, 0.66, side * 0.92);
      wing.rotation.x = side * 0.32;
      bodyGroup.add(wing);
    }
  } else if (loadout.thermalId === 'flywheel_sc') {
    const scMat = makeMat(0x22d3ee, {
      emissive: 0x22d3ee,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });
    thermalMaterials.push(scMat);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.34, 14), metalMat);
    drum.position.set(-0.55, 0.52, 0);
    const glowRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.08, 6, 16), scMat);
    glowRing.rotation.x = Math.PI / 2;
    glowRing.position.set(-0.55, 0.71, 0);
    bodyGroup.add(drum, glowRing);
  } else {
    const fallbackMat = makeMat(0x64748b);
    thermalMaterials.push(fallbackMat);
  }

  // =====================================
  // 4. 武装ユニット（後座アニメーション対応）
  // =====================================
  const weaponGroup = new THREE.Group();
  const baseWeaponX = loadout.frameId === 'sic_heavy' ? 0.55 : 0.35;
  weaponGroup.position.set(baseWeaponX, 0.22, 0);
  bodyGroup.add(weaponGroup);

  const weaponDef = WEAPONS[loadout.weaponId];
  const weaponAccent = new THREE.Color(weaponDef.color).getHex();
  const wGlowMat = makeMat(weaponAccent, {
    emissive: weaponAccent,
    emissiveIntensity: 0.85,
  });

  let muzzleX = 1.9;
  if (loadout.weaponId === 'autocannon_20') {
    const shroud = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.28, 0.36), metalMat);
    shroud.position.set(0.65, 0, 0);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 1.3, 6), lightMetalMat);
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(1.25, 0, 0);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.24, 0.28), armorMat);
    mag.position.set(0.55, 0, 0.34);
    weaponGroup.add(shroud, barrel, mag);
    muzzleX = 1.95;
  } else if (loadout.weaponId === 'burst_127') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.26, 0.3), metalMat);
    receiver.position.set(0.6, 0, 0);
    const longBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 1.75, 6), lightMetalMat);
    longBarrel.rotation.z = Math.PI / 2;
    longBarrel.position.set(1.45, 0, 0);
    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.16), wGlowMat);
    optic.position.set(0.75, 0.2, 0);
    weaponGroup.add(receiver, longBarrel, optic);
    muzzleX = 2.38;
  } else if (loadout.weaponId === 'coilgun_35') {
    const breech = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.38, 0.56), metalMat);
    breech.position.set(0.45, 0, 0);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.14, 0.12), lightMetalMat);
      rail.position.set(1.38, 0, side * 0.18);
      weaponGroup.add(rail);
    }
    for (let c = 0; c < 4; c++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.05, 5, 8), wGlowMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(0.85 + c * 0.42, 0, 0);
      weaponGroup.add(ring);
    }
    muzzleX = 2.48;
  } else if (loadout.weaponId === 'flechette_pod') {
    // flechette_pod
    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.42, 0.72), armorMat);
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
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.72, 6), lightMetalMat);
      tube.rotation.z = Math.PI / 2;
      tube.position.set(1.26, oy, oz);
      weaponGroup.add(tube);
    }
    muzzleX = 1.66;
  } else if (loadout.weaponId === 'pulse_laser') {
    const emitterBody = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.32, 0.38), armorMat);
    emitterBody.position.set(0.68, 0, 0);
    const lensBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.35, 8), lightMetalMat);
    lensBarrel.rotation.z = Math.PI / 2;
    lensBarrel.position.set(1.32, 0, 0);
    const focusLens = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.18, 8), wGlowMat);
    focusLens.rotation.z = Math.PI / 2;
    focusLens.position.set(2.04, 0, 0);
    const sideCell = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.14, 0.56), wGlowMat);
    sideCell.position.set(0.82, 0.16, 0);
    weaponGroup.add(emitterBody, lensBarrel, focusLens, sideCell);
    muzzleX = 2.18;
  } else {
    // micro_missile
    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.36, 0.42), armorMat);
      pod.position.set(0.45, 0.18, side * 0.64);
      weaponGroup.add(pod);
      for (const tz of [-0.1, 0.1]) {
        const warhead = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.24, 6), wGlowMat);
        warhead.rotation.z = -Math.PI / 2;
        warhead.position.set(1.05, 0.18, side * 0.64 + tz);
        weaponGroup.add(warhead);
      }
    }
    muzzleX = 1.28;
  }

  // マズルフラッシュ球
  const muzzleGeo = new THREE.OctahedronGeometry(0.36, 0);
  const muzzleMat = new THREE.MeshBasicMaterial({
    color: weaponAccent,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const muzzleFlash = new THREE.Mesh(muzzleGeo, muzzleMat);
  muzzleFlash.position.set(muzzleX, 0, 0);
  weaponGroup.add(muzzleFlash);

  // 3D射界散布コーン（自機や試射ベンチ用）
  let aimCone: THREE.Mesh | null = null;
  if (options.includeAimCone) {
    const coneLen = Math.min(26, weaponDef.maxRange * 0.08);
    const coneGeo = createAimConeGeometry(coneLen, BASE_AIM_CONE_HALF_ANGLE);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    aimCone = new THREE.Mesh(coneGeo, coneMat);
    aimCone.position.set(baseWeaponX + muzzleX * 0.7, -0.1, 0);
    bodyGroup.add(aimCone);
  }

  return {
    root,
    bodyGroup,
    weaponGroup,
    shadowDisc,
    muzzleFlash,
    thrustPlumes,
    rcsLeftPlumes,
    rcsRightPlumes,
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

  // ホバー浮遊と姿勢乱れ時の微振動
  const stabilityPenalty = Math.max(0, 1 - v.stability / 100);
  const hoverBob = Math.sin(v.elapsed * 4.5 + v.worldX * 0.2) * 0.09;
  const jitter = stabilityPenalty * Math.sin(v.elapsed * 32) * 0.07;
  rig.bodyGroup.position.y = rig.baseHoverY + hoverBob + jitter;
  rig.bodyGroup.rotation.z = v.pitch;
  rig.bodyGroup.rotation.x = v.roll;

  // 砲身後座アニメーション
  rig.weaponGroup.position.x = rig.baseWeaponX - v.recoilAnim * 0.28;

  // マズルフラッシュ
  const muzzleMat = rig.muzzleFlash.material as THREE.MeshBasicMaterial;
  if (v.muzzleFlash > 0) {
    const s = 0.8 + Math.random() * 0.7;
    rig.muzzleFlash.scale.set(s * 1.4, s, s);
    muzzleMat.opacity = 0.9;
  } else {
    muzzleMat.opacity = 0;
  }

  // 推進プルーム伸縮
  const boost = v.overdrive ? 1.55 : v.cooling ? 0.45 : 1.0;
  const flicker = 0.85 + Math.random() * 0.3;
  const plumeScaleX = Math.max(0.18, v.thrustIntensity * boost * flicker);
  for (const plume of rig.thrustPlumes) {
    plume.scale.set(plumeScaleX, 0.8 + v.thrustIntensity * 0.35, 0.8 + v.thrustIntensity * 0.35);
    const mat = plume.material as THREE.MeshBasicMaterial;
    mat.opacity = 0.28 + Math.min(0.65, v.thrustIntensity * 0.65 * boost);
    if (v.cooling) {
      mat.color.setHex(0x93c5fd);
    } else if (v.overdrive) {
      mat.color.setHex(0xf59e0b);
    } else {
      mat.color.setHex((plume.userData.baseColor as number) ?? 0x22d3ee);
    }
  }

  // RCSガス噴射点滅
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

  // 発熱表現（エミッシブ赤熱）
  const glow = v.overheated ? 1.0 : Math.max(0, (v.heatRatio - 0.45) / 0.55) * 0.75;
  for (const tMat of rig.thermalMaterials) {
    if (v.cooling) {
      tMat.emissive.setHex(0x38bdf8);
      tMat.emissiveIntensity = 0.55;
    } else if (glow > 0.05) {
      tMat.emissive.setHex(v.overheated ? 0xef4444 : 0xf97316);
      tMat.emissiveIntensity = glow;
    } else {
      tMat.emissive.setHex(0x000000);
      tMat.emissiveIntensity = 0;
    }
  }

  // 被弾フラッシュ
  for (const bMat of rig.bodyMaterials) {
    if (v.hitFlash > 0) {
      bMat.emissive.setHex(0xf8fafc);
      bMat.emissiveIntensity = 0.85;
    } else {
      bMat.emissive.setHex(0x000000);
      bMat.emissiveIntensity = 0;
    }
  }

  // 3D射界散布コーン更新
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
