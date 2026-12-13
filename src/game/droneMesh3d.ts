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
// Ril × 鳥山明 愛嬌＆精密メカ造形ヘルパー群
// （丸みシルエット・インクライナー輪郭・Rilフェイスバイザー・オレンジドックリング）
// ============================================================================
function makeChunkyBox(
  w: number,
  h: number,
  d: number,
  radius = 0.085,
): RoundedBoxGeometry {
  const maxR = Math.min(w, h, d) * 0.45;
  return new RoundedBoxGeometry(w, h, d, 3, Math.min(radius, maxR));
}

function makeTubePipe(
  pts: [number, number, number][],
  radius: number,
  mat: THREE.Material,
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const geo = new THREE.TubeGeometry(curve, 14, radius, 10, false);
  return new THREE.Mesh(geo, mat);
}

/** 鳥山明・Ril設定画風の繊細な手描き黒インク輪郭（凸丸型シェル専用・影なし） */
function addInkShell(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  inkMat: THREE.Material,
  thickness = 1.032,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  const outline = new THREE.Mesh(geo, inkMat);
  outline.scale.setScalar(thickness);
  outline.userData.noShadow = true;
  mesh.add(outline);
  return mesh;
}

/** 丸角スタジアム形状（2D Shape）を生成 */
function createPillShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cr = Math.min(r, hw, hh);
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh);
  s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return s;
}

/**
 * Ril（リル）正面写真そのままの愛嬌ある丸角黒フェイスモニター＋発光ピクセル目
 * +X 方向（機体正面）に向けて湾曲フィットするスクリーン＆凹型ガンメタル枠
 */
function addRilFaceVisor(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  curveDepth: number,
  bezelMat: THREE.Material,
  faceMat: THREE.Material,
  inkMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  // 1. 凹んだ丸角黒フレームベゼル（立体感のある厚枠）
  const outer = createPillShape(w + 0.08, h + 0.08, Math.min(w, h) * 0.42);
  const bezelGeo = new THREE.ExtrudeGeometry(outer, {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 3,
    curveSegments: 14,
  });
  bezelGeo.translate(0, 0, -0.09);
  bezelGeo.rotateY(Math.PI / 2);
  const bezel = addInkShell(bezelGeo, bezelMat, inkMat, 1.03);
  g.add(bezel);

  // 2. 丸角ピル型モニター画面（UVを[0..1]に正規化し、曲面に合わせて緩やかに湾曲）
  const inner = createPillShape(w, h, Math.min(w, h) * 0.4);
  const screenGeo = new THREE.ShapeGeometry(inner, 14);
  const posAttr = screenGeo.attributes.position;
  const uvArr = new Float32Array(posAttr.count * 2);
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    const u = THREE.MathUtils.clamp(px / w + 0.5, 0, 1);
    const v = THREE.MathUtils.clamp(py / h + 0.5, 0, 1);
    uvArr[i * 2] = u;
    uvArr[i * 2 + 1] = v;
    // 丸顔に沿う柔らかな前湾曲
    const nx = (px / (w * 0.5)) || 0;
    const ny = (py / (h * 0.5)) || 0;
    const bulge = Math.max(0, 1 - (nx * nx * 0.65 + ny * ny * 0.35)) * curveDepth;
    posAttr.setZ(i, 0.025 + bulge);
  }
  screenGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  screenGeo.rotateY(Math.PI / 2);
  screenGeo.computeVertexNormals();

  const screen = new THREE.Mesh(screenGeo, faceMat);
  screen.userData.noShadow = true;
  g.add(screen);

  parent.add(g);
  return g;
}

/**
 * Ril象徴パーツ：側面オレンジ・多機能ハンドドックリング
 * （外周ティール枠＋安全オレンジリング＋凹ボルト＋内部ガンメタル回転ソケット）
 */
function addRilSideRing(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sideSign: number,
  radius: number,
  tealMat: THREE.Material,
  orangeMat: THREE.Material,
  gunmetalMat: THREE.Material,
  steelMat: THREE.Material,
  inkMat: THREE.Material,
  openSocket = false,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  // ベース黒マウントカラー
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.06, radius * 1.12, 0.14, 22),
    gunmetalMat,
  );
  base.rotation.x = Math.PI / 2;

  // 鮮やかな安全オレンジの丸リング（Rilのチャームポイント！）
  const orangeRing = addInkShell(
    new THREE.CylinderGeometry(radius * 0.96, radius * 1.04, 0.17, 22),
    orangeMat,
    inkMat,
    1.032,
  );
  orangeRing.rotation.x = Math.PI / 2;
  orangeRing.position.z = sideSign * 0.05;

  // オレンジリング外縁の溝＆固定ピン（6点）
  const pinGeo = new THREE.SphereGeometry(radius * 0.085, 8, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const pin = new THREE.Mesh(pinGeo, gunmetalMat);
    pin.position.set(
      Math.cos(a) * radius * 0.78,
      Math.sin(a) * radius * 0.78,
      sideSign * 0.135,
    );
    g.add(pin);
  }

  g.add(base, orangeRing);

  if (openSocket) {
    // 展開状態：内部の緻密な多機能ツール回転チャックが覗く構造
    const socket = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, 0.16, 18),
      gunmetalMat,
    );
    socket.rotation.x = Math.PI / 2;
    socket.position.z = sideSign * 0.09;
    const chuck = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.44, radius * 0.09, 8, 18),
      steelMat,
    );
    chuck.position.z = sideSign * 0.16;
    g.add(socket, chuck);
  } else {
    // 収納状態：丸みを帯びたティール装甲蓋ハッチ
    const lid = addInkShell(
      new THREE.CylinderGeometry(radius * 0.64, radius * 0.74, 0.14, 20),
      tealMat,
      inkMat,
      1.035,
    );
    lid.rotation.x = Math.PI / 2;
    lid.position.z = sideSign * 0.12;
    const boss = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 0.24, 12, 10),
      gunmetalMat,
    );
    boss.scale.set(1, 1, 0.45);
    boss.position.z = sideSign * 0.19;
    g.add(lid, boss);
  }

  parent.add(g);
  return g;
}

/**
 * Ril象徴パーツ：頭頂ティール放熱ルーバープレート＋オレンジ先端ミニアンテナ
 */
function addRilTopCrest(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  scale: number,
  tealMat: THREE.Material,
  gunmetalMat: THREE.Material,
  orangeMat: THREE.Material,
  inkMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);

  const plate = addInkShell(makeChunkyBox(0.42, 0.12, 0.46, 0.045), tealMat, inkMat, 1.04);
  g.add(plate);

  // 2本の小さな黒い吸気スリット
  for (const dx of [-0.07, 0.07]) {
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.04, 0.24), gunmetalMat);
    slot.position.set(dx, 0.055, 0);
    g.add(slot);
  }

  // 可愛いちょこんと直立アンテナ＋丸いオレンジ発光キャップ
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.105, 0.08, 12), tealMat);
  collar.position.set(-0.02, 0.09, 0);
  const rod = addInkShell(
    new THREE.CylinderGeometry(0.036, 0.042, 0.42, 12),
    gunmetalMat,
    inkMat,
    1.08,
  );
  rod.position.set(-0.02, 0.32, 0);
  const tip = addInkShell(new THREE.SphereGeometry(0.048, 12, 10), orangeMat, inkMat, 1.08);
  tip.position.set(-0.02, 0.54, 0);
  g.add(collar, rod, tip);

  parent.add(g);
  return g;
}

/** Ril象徴パーツ：ぷっくり可愛いドーム足ポッド＋リブ付き金属カラー */
function addRilPodFoot(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  radius: number,
  tealMat: THREE.Material,
  steelMat: THREE.Material,
  gunmetalMat: THREE.Material,
  inkMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.92, radius * 1.02, radius * 0.45, 16),
    steelMat,
  );
  collar.position.y = radius * 0.18;
  const groove = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.96, radius * 0.1, 8, 16),
    gunmetalMat,
  );
  groove.rotation.x = Math.PI / 2;
  groove.position.y = radius * 0.16;

  const dome = addInkShell(
    new THREE.SphereGeometry(radius, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.65),
    tealMat,
    inkMat,
    1.045,
  );
  dome.rotation.x = Math.PI;
  dome.position.y = radius * 0.08;

  const sole = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.72, radius * 0.64, radius * 0.14, 14),
    gunmetalMat,
  );
  sole.position.y = -radius * 0.54;

  g.add(collar, groove, dome, sole);
  parent.add(g);
  return g;
}

/** Ril左手／右手の精密多機能3本爪メカニカルハンド（可愛い外装とのギャップ演出） */
function addRilMultiToolClaw(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  gunmetalMat: THREE.Material,
  steelMat: THREE.Material,
  orangeMat: THREE.Material,
  inkMat: THREE.Material,
  scale = 1.0,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);

  const cuff = addInkShell(
    new THREE.CylinderGeometry(0.16, 0.18, 0.28, 14),
    gunmetalMat,
    inkMat,
    1.04,
  );
  cuff.rotation.z = Math.PI / 2;
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.036, 8, 16), orangeMat);
  band.rotation.y = Math.PI / 2;
  band.position.x = 0.04;
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.24, 12), steelMat);
  core.rotation.z = Math.PI / 2;
  core.position.x = 0.22;
  g.add(cuff, band, core);

  // 3本の精密な可動クロー指
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const fingerGroup = new THREE.Group();
    fingerGroup.position.set(0.28, Math.sin(a) * 0.1, Math.cos(a) * 0.1);
    const seg1 = new THREE.Mesh(makeChunkyBox(0.24, 0.055, 0.06, 0.02), steelMat);
    seg1.position.set(0.1, Math.sin(a) * 0.04, Math.cos(a) * 0.04);
    const joint = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), orangeMat);
    joint.position.set(0.22, Math.sin(a) * 0.06, Math.cos(a) * 0.06);
    const seg2 = new THREE.Mesh(makeChunkyBox(0.2, 0.045, 0.05, 0.015), gunmetalMat);
    seg2.position.set(0.32, Math.sin(a) * 0.025, Math.cos(a) * 0.025);
    fingerGroup.add(seg1, joint, seg2);
    g.add(fingerGroup);
  }

  parent.add(g);
  return g;
}

/** 鳥山メカ定番：丸型ドームリベット列 */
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

/** 鳥山メカ定番：蛇腹（ジャバラ）ゴムブーツ関節 */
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
      new THREE.TorusGeometry(radius, spacing * 0.44, 8, 16),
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
  inkMat: THREE.Material,
): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (axis === 'x') g.rotation.z = -Math.PI / 2;
  const lid = addInkShell(
    new THREE.CylinderGeometry(radius * 0.92, radius, 0.1, 18),
    hatchMat,
    inkMat,
    1.04,
  );
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.032, 8, 20), ironMat);
  rim.rotation.x = Math.PI / 2;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.34, 0.025, 6, 12, Math.PI), ironMat);
  handle.position.set(0, 0.05, 0);
  g.add(lid, rim, handle);
  addRivetRing(g, 0, 0.055, 0, radius * 0.78, 8, 0.024, 'y', ironMat);
  parent.add(g);
}

/** 軍用マフラー排気煙突（丸みのある短いパイプ＋黒スス先端） */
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
  const muffler = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.45, radius * 1.45, height * 0.52, 12), pipeMat);
  muffler.position.y = height * 0.3;
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 12), pipeMat);
  pipe.position.y = height * 0.5;
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.12, radius * 1.05, height * 0.18, 12), sootMat);
  tip.position.y = height;
  tip.rotation.z = 0.42;
  g.add(muffler, pipe, tip);
  parent.add(g);
}

/** 軍用ウィップ無線アンテナ（丸いオレンジ玉先端付き） */
function addWhipAntenna(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  height: number,
  ironMat: THREE.Material,
  tipMat: THREE.Material,
): void {
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.072, 0.12, 10), ironMat);
  base.position.set(x, y, z);
  const whip = makeTubePipe(
    [
      [x, y + 0.04, z],
      [x - 0.05, y + height * 0.55, z],
      [x - 0.18, y + height, z],
    ],
    0.017,
    ironMat,
  );
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), tipMat);
  ball.position.set(x - 0.18, y + height, z);
  parent.add(base, whip, ball);
}

/** 精密油圧ダンパー（サテン鋼ロッド＋ガンメタルシリンダー＋オレンジカラー） */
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

/** 軍用ドラム関節（丸型オレンジリング付きジョイント） */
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
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16), ironMat);
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, width + 0.04, 14),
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

/** 艶消しヴィンテージ塗装 PBR マテリアル（ギラつきゼロ・クリアコート不使用） */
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
    emissiveMap?: THREE.Texture | null;
    normalScale?: number;
    envMapIntensity?: number;
    depthWrite?: boolean;
  } = {},
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.76,
    metalness: options.metalness ?? 0.14,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    side: options.side ?? THREE.FrontSide,
    envMapIntensity: options.envMapIntensity ?? 0.58,
    depthWrite: options.depthWrite ?? true,
  });
  if (options.map) {
    mat.map = options.map;
  } else if (options.texSet?.map) {
    mat.map = options.texSet.map;
  }
  if (options.emissiveMap) {
    mat.emissiveMap = options.emissiveMap;
  }
  if (options.texSet?.normalMap) {
    mat.normalMap = options.texSet.normalMap;
    const ns = options.normalScale ?? 0.65;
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
    opacity: 0.78,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.baseColor = color;
  mesh.userData.noShadow = true;
  return mesh;
}

function makeRcsPlumeMesh(sideSign: number): THREE.Mesh {
  const geo = new THREE.ConeGeometry(0.11, 0.54, 8);
  geo.rotateX(sideSign > 0 ? Math.PI / 2 : -Math.PI / 2);
  geo.translate(0, 0, sideSign * 0.27);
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
  // Ril（リル）× 鳥山明 ヴィンテージ・ミリタリーカラーパレット
  // 自機：温かみのあるヴィンテージクリーム × ミリタリーティール × 安全オレンジ × ガンメタル
  // 敵機：サンドクリーム × レッドリボン赤錆 × 警戒アンバー × チャコール
  // =========================================================================
  const creamShellMat = makeMilitaryMat(isPlayer ? 0xf2ead6 : 0xdccfb8, {
    roughness: 0.74,
    metalness: 0.1,
    texSet: textures.armorMetal,
    normalScale: 0.52,
    envMapIntensity: 0.55,
  });
  const tealHullMat = makeMilitaryMat(isPlayer ? 0x3e7a6d : 0xa64236, {
    roughness: 0.74,
    metalness: 0.16,
    texSet: textures.armorMetal,
    normalScale: 0.62,
    envMapIntensity: 0.58,
  });
  const orangeRingMat = makeMilitaryMat(isPlayer ? 0xe87b1e : 0xe09b28, {
    roughness: 0.64,
    metalness: 0.15,
    texSet: textures.armorMetal,
    normalScale: 0.45,
    envMapIntensity: 0.6,
  });
  const oliveSubMat = makeMilitaryMat(isPlayer ? 0x6f7f58 : 0x525956, {
    roughness: 0.8,
    metalness: 0.14,
    texSet: textures.armorMetal,
    normalScale: 0.6,
    envMapIntensity: 0.52,
  });
  const gunmetalMat = makeMilitaryMat(0x323738, {
    roughness: 0.64,
    metalness: 0.52,
    texSet: textures.armorMetal,
    normalScale: 0.48,
    envMapIntensity: 0.7,
  });
  const steelMat = makeMilitaryMat(0x848b8d, {
    roughness: 0.48,
    metalness: 0.66,
    envMapIntensity: 0.82,
  });
  const brassMat = makeMilitaryMat(0xb38f48, {
    roughness: 0.5,
    metalness: 0.58,
    envMapIntensity: 0.76,
  });
  const rubberMat = makeMilitaryMat(0x252829, {
    roughness: 0.92,
    metalness: 0.04,
    texSet: textures.carbonWeave,
    normalScale: 0.58,
    envMapIntensity: 0.32,
  });
  const sootMat = makeMilitaryMat(0x1d1f1e, {
    roughness: 0.96,
    metalness: 0.08,
    envMapIntensity: 0.25,
  });

  // 鳥山明設定画風の繊細な手描き黒インク輪郭マテリアル
  const inkOutlineMat = new THREE.MeshBasicMaterial({
    color: 0x1b1e1d,
    side: THREE.BackSide,
  });

  // RilドットマトリクスLEDフェイス画面（暗いモニタ＋優しい黄色ピクセル丸目）
  const faceTex = isPlayer ? textures.rilFacePlayer : textures.rilFaceEnemy;
  const rilFaceMat = makeMilitaryMat(0xffffff, {
    roughness: 0.28,
    metalness: 0.08,
    map: faceTex,
    emissive: 0xffffff,
    emissiveMap: faceTex,
    emissiveIntensity: 0.78,
    envMapIntensity: 0.45,
  });

  // 補助レンズ（センサー・照準器・小型ランプ用）
  const warmLensHex = isPlayer ? 0xffd84a : 0xf06538;
  const lensGlowMat = makeMilitaryMat(warmLensHex, {
    roughness: 0.24,
    metalness: 0.08,
    emissive: warmLensHex,
    emissiveIntensity: 0.75,
    envMapIntensity: 0.65,
  });

  const bodyMaterials: THREE.MeshStandardMaterial[] = [
    creamShellMat,
    tealHullMat,
    orangeRingMat,
    oliveSubMat,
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
    alli_std: 1.82,
    gyro_frame: 2.12,
    orbital_ti: 1.98,
    sic_heavy: 2.28,
  };
  const shadowRadius = shadowRadiusMap[loadout.frameId] ?? 1.82;
  const shadowGeo = new THREE.CircleGeometry(shadowRadius, 28);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x151715,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.03;
  shadowDisc.userData.noShadow = true;
  root.add(shadowDisc);

  // =========================================================================
  // 1. Ril × 鳥山明風・愛嬌たっぷり8形態ミリタリーロボット造形
  // =========================================================================
  let mount: ChassisMountSpec;

  if (loadout.frameId === 'beast_quad') {
    // -----------------------------------------------------------------------
    // 🐺 獣型・Rilハウンド四足ロボ（丸カプセル胴＋垂れ可愛レーダー耳＋4本ドーム足）
    // -----------------------------------------------------------------------
    const bodyUpper = addInkShell(
      new THREE.CapsuleGeometry(0.56, 0.92, 12, 22),
      creamShellMat,
      inkOutlineMat,
      1.03,
    );
    bodyUpper.rotation.z = Math.PI / 2;
    bodyUpper.scale.set(0.95, 1.0, 1.02);
    bodyUpper.position.set(-0.08, 0.24, 0);

    const bellyShell = addInkShell(
      new THREE.CapsuleGeometry(0.52, 0.86, 10, 20),
      tealHullMat,
      inkOutlineMat,
      1.03,
    );
    bellyShell.rotation.z = Math.PI / 2;
    bellyShell.position.set(-0.08, 0.04, 0);

    const waistSeam = new THREE.Mesh(new THREE.TorusGeometry(0.57, 0.045, 8, 24), gunmetalMat);
    waistSeam.rotation.y = Math.PI / 2;
    waistSeam.position.set(-0.1, 0.18, 0);
    bodyGroup.add(bodyUpper, bellyShell, waistSeam);

    addRoundHatch(bodyGroup, -0.58, 0.72, 0, 0.24, 'y', tealHullMat, gunmetalMat, inkOutlineMat);

    // 側面Rilオレンジドックリング＆短いマフラー排気管
    for (const side of [-1, 1]) {
      addRilSideRing(
        bodyGroup,
        -0.06,
        0.2,
        side * 0.52,
        side,
        0.26,
        tealHullMat,
        orangeRingMat,
        gunmetalMat,
        steelMat,
        inkOutlineMat,
        false,
      );
      addExhaustStack(bodyGroup, -0.78, 0.36, side * 0.4, 0.48, 0.06, steelMat, sootMat, 0.34);
    }

    // 愛嬌満点の丸頭ハウンドヘッド（Rilピクセル目バイザー＋ボタン鼻＋丸レーダー耳）
    const headGroup = new THREE.Group();
    headGroup.position.set(0.92, 0.46, 0);
    addBellowsJoint(headGroup, -0.14, -0.06, 0, 0.22, 3, 0.08, 'x', rubberMat);

    const headTop = addInkShell(
      new THREE.SphereGeometry(0.52, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
      creamShellMat,
      inkOutlineMat,
      1.032,
    );
    headTop.position.set(0.18, 0.14, 0);
    const headBot = addInkShell(
      new THREE.SphereGeometry(0.52, 24, 14, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48),
      tealHullMat,
      inkOutlineMat,
      1.032,
    );
    headBot.position.set(0.18, 0.14, 0);
    const neckRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.055, 8, 20), orangeRingMat);
    neckRing.rotation.y = Math.PI / 2;
    neckRing.position.set(-0.02, 0.06, 0);
    const noseBtn = addInkShell(new THREE.SphereGeometry(0.1, 12, 10), gunmetalMat, inkOutlineMat, 1.06);
    noseBtn.position.set(0.72, 0.02, 0);
    headGroup.add(headTop, headBot, neckRing, noseBtn);

    // Rilフェイスモニター（大きな黄色ピクセル目＆3本頬マーク）
    addRilFaceVisor(headGroup, 0.64, 0.17, 0, 0.54, 0.28, 0.055, gunmetalMat, rilFaceMat, inkOutlineMat);

    // ちょこんと可愛い丸みレーダー耳（外ティール・内オレンジ）＋頭頂アンテナ
    for (const side of [-1, 1]) {
      const ear = addInkShell(
        new THREE.CapsuleGeometry(0.12, 0.24, 8, 12),
        tealHullMat,
        inkOutlineMat,
        1.045,
      );
      ear.position.set(0.1, 0.64, side * 0.34);
      ear.rotation.z = 0.26;
      ear.rotation.x = side * 0.24;
      const earInner = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), orangeRingMat);
      earInner.position.set(0.16, 0.62, side * 0.36);
      headGroup.add(ear, earInner);
    }
    addRilTopCrest(headGroup, 0.14, 0.62, 0, 0.64, tealHullMat, gunmetalMat, orangeRingMat, inkOutlineMat);
    bodyGroup.add(headGroup);

    // 4本むっちり短足ドームパオ脚
    const legSpecs: [number, number, number][] = [
      [0.48, -0.06, -0.58],
      [0.48, -0.06, 0.58],
      [-0.64, -0.06, -0.58],
      [-0.64, -0.06, 0.58],
    ];
    legSpecs.forEach(([lx, ly, lz], idx) => {
      const side = lz < 0 ? -1 : 1;
      const isFront = idx < 2;
      const legPivot = new THREE.Group();
      legPivot.position.set(lx, ly, lz);

      addMilitaryDrumJoint(legPivot, 0, 0, -side * 0.04, 0.17, 0.22, 'z', gunmetalMat, orangeRingMat);
      const thigh = addInkShell(
        new THREE.CapsuleGeometry(0.15, 0.32, 8, 14),
        creamShellMat,
        inkOutlineMat,
        1.04,
      );
      thigh.position.set(isFront ? 0.08 : -0.1, -0.26, side * 0.06);
      thigh.rotation.z = isFront ? 0.24 : -0.28;
      addBellowsJoint(legPivot, isFront ? 0.14 : -0.18, -0.5, side * 0.08, 0.12, 3, 0.06, 'y', rubberMat);
      const shin = addInkShell(
        new THREE.CapsuleGeometry(0.125, 0.34, 8, 12),
        tealHullMat,
        inkOutlineMat,
        1.045,
      );
      shin.position.set(isFront ? 0.06 : -0.08, -0.76, side * 0.08);
      shin.rotation.z = isFront ? -0.18 : 0.22;
      legPivot.add(thigh, shin);

      addRilPodFoot(legPivot, isFront ? 0.02 : 0.0, -1.04, side * 0.08, 0.22, tealHullMat, steelMat, gunmetalMat, inkOutlineMat);

      bodyGroup.add(legPivot);
      registerLimb(legPivot, 'quadLeg', idx * Math.PI * 0.5);
    });

    // ピンと揺れる可愛いアンテナ尻尾（オレンジ先端）
    const tailPivot = new THREE.Group();
    tailPivot.position.set(-1.12, 0.36, 0);
    const tailPipe = makeTubePipe(
      [
        [0, 0, 0],
        [-0.36, 0.22, 0],
        [-0.68, 0.44, 0],
      ],
      0.065,
      gunmetalMat,
    );
    const tailBall = addInkShell(new THREE.SphereGeometry(0.13, 14, 12), orangeRingMat, inkOutlineMat, 1.05);
    tailBall.position.set(-0.68, 0.44, 0);
    tailPivot.add(tailPipe, tailBall);
    bodyGroup.add(tailPivot);
    registerLimb(tailPivot, 'tail', 0);

    mount = {
      singleWeaponPos: [0.22, 0.92, 0],
      twinWeaponPos: [0.16, 0.84, 0],
      backpackPos: [-0.94, 0.34, 0],
      sensorPos: [0.8, 0.92, 0],
      batteryPos: [-0.42, -0.22, 0],
      coolingPos: [-0.66, 0.58, 0],
      navPos: [-0.14, 0.32, 0.78],
      baseHoverY: 1.72,
    };
  } else if (loadout.frameId === 'insect_mantis') {
    // -----------------------------------------------------------------------
    // 🦗 虫型・Rilハチさん丸メカ（ぷっくり縞模様お尻＋大きな黄色目＋半透明4枚丸翅）
    // -----------------------------------------------------------------------
    const thoraxTop = addInkShell(
      new THREE.SphereGeometry(0.56, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
      creamShellMat,
      inkOutlineMat,
      1.03,
    );
    thoraxTop.scale.set(1.14, 0.92, 0.96);
    thoraxTop.position.set(0.08, 0.16, 0);
    const thoraxBot = addInkShell(
      new THREE.SphereGeometry(0.56, 24, 14, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48),
      tealHullMat,
      inkOutlineMat,
      1.03,
    );
    thoraxBot.scale.set(1.14, 0.92, 0.96);
    thoraxBot.position.set(0.08, 0.16, 0);
    bodyGroup.add(thoraxTop, thoraxBot);

    // ぷっくり可愛らしいオレンジ＆クリームのハチ縞お尻！
    const abdomen = new THREE.Group();
    abdomen.position.set(-0.98, 0.12, 0);
    abdomen.rotation.z = -0.14;
    const abdShell = addInkShell(
      new THREE.SphereGeometry(0.54, 22, 16),
      creamShellMat,
      inkOutlineMat,
      1.032,
    );
    abdShell.scale.set(1.24, 0.86, 0.88);
    abdomen.add(abdShell);
    for (let s = 0; s < 3; s++) {
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.45 - s * 0.055, 0.06, 10, 22),
        s % 2 === 0 ? orangeRingMat : gunmetalMat,
      );
      band.rotation.y = Math.PI / 2;
      band.position.x = 0.24 - s * 0.28;
      abdomen.add(band);
    }
    const stinger = addInkShell(
      new THREE.ConeGeometry(0.11, 0.34, 12),
      steelMat,
      inkOutlineMat,
      1.05,
    );
    stinger.rotation.z = Math.PI / 2;
    stinger.position.set(-0.76, -0.02, 0);
    abdomen.add(stinger);
    bodyGroup.add(abdomen);
    registerLimb(abdomen, 'tail', 0);

    // まん丸可愛い頭（大きなRilピクセル目バイザー＋オレンジ玉触角2本）
    const head = new THREE.Group();
    head.position.set(0.84, 0.32, 0);
    const headDome = addInkShell(
      new THREE.SphereGeometry(0.48, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
      creamShellMat,
      inkOutlineMat,
      1.032,
    );
    const headChin = addInkShell(
      new THREE.SphereGeometry(0.48, 22, 14, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48),
      tealHullMat,
      inkOutlineMat,
      1.032,
    );
    head.add(headDome, headChin);
    addRilFaceVisor(head, 0.44, 0.03, 0, 0.56, 0.3, 0.06, gunmetalMat, rilFaceMat, inkOutlineMat);

    for (const side of [-1, 1]) {
      const antPivot = new THREE.Group();
      antPivot.position.set(0.1, 0.42, side * 0.18);
      const stalk = makeTubePipe(
        [
          [0, 0, 0],
          [0.14, 0.28, side * 0.14],
          [0.34, 0.44, side * 0.24],
        ],
        0.028,
        gunmetalMat,
      );
      const ball = addInkShell(new THREE.SphereGeometry(0.085, 12, 10), orangeRingMat, inkOutlineMat, 1.06);
      ball.position.set(0.34, 0.44, side * 0.24);
      antPivot.add(stalk, ball);
      head.add(antPivot);
      registerLimb(antPivot, 'antenna', side > 0 ? 0 : Math.PI);
    }
    bodyGroup.add(head);

    // 6本のちんまり可愛い丸関節足
    const legX = [0.36, 0.0, -0.36];
    legX.forEach((lx, row) => {
      for (const side of [-1, 1]) {
        const legPivot = new THREE.Group();
        legPivot.position.set(lx, -0.22, side * 0.44);
        const seg1 = addInkShell(
          new THREE.CapsuleGeometry(0.065, 0.28, 6, 10),
          gunmetalMat,
          inkOutlineMat,
          1.05,
        );
        seg1.position.set(0, -0.1, side * 0.16);
        seg1.rotation.x = side * 0.72;
        const knee = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), orangeRingMat);
        knee.position.set(0, -0.2, side * 0.32);
        const seg2 = addInkShell(
          new THREE.CapsuleGeometry(0.055, 0.36, 6, 10),
          tealHullMat,
          inkOutlineMat,
          1.05,
        );
        seg2.position.set(0, -0.48, side * 0.38);
        seg2.rotation.x = side * 0.12;
        const footBall = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), rubberMat);
        footBall.position.set(0, -0.7, side * 0.4);
        legPivot.add(seg1, knee, seg2, footBall);
        bodyGroup.add(legPivot);
        registerLimb(legPivot, 'insectLeg', row * 1.1 + (side > 0 ? 0 : Math.PI));
      }
    });

    // 4枚の丸みハニーアンバー半透明翅＋オレンジ肩ドック
    const wingMat = makeMilitaryMat(0xecd49a, {
      roughness: 0.36,
      metalness: 0.05,
      map: textures.insectWing,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      envMapIntensity: 0.4,
      depthWrite: false,
    });
    for (const side of [-1, 1]) {
      addRilSideRing(bodyGroup, 0.08, 0.3, side * 0.44, side, 0.18, tealHullMat, orangeRingMat, gunmetalMat, steelMat, inkOutlineMat, false);
      const wingConfigs: [number, number, number, number][] = [
        [0.14, 1.38, 0.56, 0.22],
        [-0.2, 1.08, 0.44, -0.16],
      ];
      wingConfigs.forEach(([wx, span, chord, sweep], wi) => {
        const wPivot = new THREE.Group();
        wPivot.position.set(wx, 0.54, side * 0.26);
        const wingBlade = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), wingMat);
        wingBlade.rotation.x = -Math.PI / 2;
        wingBlade.scale.set(chord, span, 1);
        wingBlade.position.set(-0.22 + sweep * 0.4, 0.06, side * span * 0.48);
        wingBlade.rotation.z = side * (0.28 + sweep);
        wingBlade.userData.noShadow = true;
        wPivot.add(wingBlade);
        bodyGroup.add(wPivot);
        registerLimb(wPivot, side < 0 ? 'insectWingL' : 'insectWingR', wi * 0.9);
      });
    }

    mount = {
      singleWeaponPos: [0.36, -0.26, 0],
      twinWeaponPos: [0.24, 0.06, 0],
      backpackPos: [-0.46, 0.44, 0],
      sensorPos: [0.76, 0.78, 0],
      batteryPos: [-0.24, -0.32, 0],
      coolingPos: [-0.28, 0.48, 0],
      navPos: [0.06, 0.22, 0.64],
      baseHoverY: 1.76,
    };
  } else if (loadout.frameId === 'cfrp_light') {
    // -----------------------------------------------------------------------
    // 🦅 鳥型・Rilフクロウ飛行機ロボ（ぷっくり丸胴＋オレンジ嘴＋丸翼＋羽尾）
    // -----------------------------------------------------------------------
    const bodyTop = addInkShell(
      new THREE.SphereGeometry(0.62, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.54),
      creamShellMat,
      inkOutlineMat,
      1.03,
    );
    bodyTop.scale.set(1.24, 0.92, 0.96);
    bodyTop.position.set(0.0, 0.14, 0);
    const bodyBot = addInkShell(
      new THREE.SphereGeometry(0.62, 24, 14, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
      tealHullMat,
      inkOutlineMat,
      1.03,
    );
    bodyBot.scale.set(1.24, 0.92, 0.96);
    bodyBot.position.set(0.0, 0.14, 0);
    bodyGroup.add(bodyTop, bodyBot);

    // 大きなまん丸フクロウ頭＋Rilピクセル目＋可愛いオレンジ丸嘴
    const birdHead = new THREE.Group();
    birdHead.position.set(0.76, 0.44, 0);
    const hTop = addInkShell(
      new THREE.SphereGeometry(0.46, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.55),
      creamShellMat,
      inkOutlineMat,
      1.032,
    );
    const hBot = addInkShell(
      new THREE.SphereGeometry(0.46, 22, 14, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
      tealHullMat,
      inkOutlineMat,
      1.032,
    );
    const beak = addInkShell(new THREE.ConeGeometry(0.14, 0.34, 14), orangeRingMat, inkOutlineMat, 1.045);
    beak.rotation.z = -Math.PI / 2;
    beak.position.set(0.56, -0.06, 0);
    birdHead.add(hTop, hBot, beak);
    addRilFaceVisor(birdHead, 0.42, 0.08, 0, 0.5, 0.25, 0.055, gunmetalMat, rilFaceMat, inkOutlineMat);
    addRilTopCrest(birdHead, 0.0, 0.44, 0, 0.62, tealHullMat, gunmetalMat, orangeRingMat, inkOutlineMat);
    for (const side of [-1, 1]) {
      addRilSideRing(birdHead, 0.04, 0.02, side * 0.39, side, 0.16, tealHullMat, orangeRingMat, gunmetalMat, steelMat, inkOutlineMat, false);
    }
    bodyGroup.add(birdHead);

    // 丸みのあるレトロ飛行機翼（クリーム＋ティール翼端＋オレンジ帯）
    for (const side of [-1, 1]) {
      const wingPivot = new THREE.Group();
      wingPivot.position.set(0.1, 0.24, side * 0.48);
      addMilitaryDrumJoint(wingPivot, 0, 0, 0, 0.18, 0.2, 'x', gunmetalMat, orangeRingMat);

      const innerWing = addInkShell(
        makeChunkyBox(0.84, 0.16, 1.08, 0.075),
        creamShellMat,
        inkOutlineMat,
        1.032,
      );
      innerWing.position.set(-0.08, 0.06, side * 0.62);
      innerWing.rotation.y = side * -0.18;

      const tipWing = addInkShell(
        new THREE.CapsuleGeometry(0.28, 0.56, 8, 14),
        tealHullMat,
        inkOutlineMat,
        1.035,
      );
      tipWing.rotation.x = Math.PI / 2;
      tipWing.scale.set(1.22, 1.0, 0.32);
      tipWing.position.set(-0.28, 0.1, side * 1.48);

      const stripe = new THREE.Mesh(makeChunkyBox(0.76, 0.18, 0.16, 0.04), orangeRingMat);
      stripe.position.set(-0.16, 0.07, side * 1.02);
      stripe.rotation.y = side * -0.18;

      wingPivot.add(innerWing, tipWing, stripe);
      bodyGroup.add(wingPivot);
      registerLimb(wingPivot, side < 0 ? 'avianWingL' : 'avianWingR', 0);

      // 可愛い丸ドーム足
      addRilPodFoot(bodyGroup, -0.08, -0.58, side * 0.34, 0.22, tealHullMat, steelMat, gunmetalMat, inkOutlineMat);
    }

    // ぴょんと跳ねた扇尾翼
    const tailPivot = new THREE.Group();
    tailPivot.position.set(-0.78, 0.24, 0);
    for (const tz of [-0.26, 0, 0.26]) {
      const feather = addInkShell(
        new THREE.CapsuleGeometry(0.13, 0.58, 8, 12),
        tz === 0 ? orangeRingMat : tealHullMat,
        inkOutlineMat,
        1.04,
      );
      feather.rotation.z = Math.PI / 2;
      feather.scale.set(1.0, 1.0, 0.42);
      feather.position.set(-0.38, 0.04, tz);
      feather.rotation.y = -tz * 0.65;
      tailPivot.add(feather);
    }
    bodyGroup.add(tailPivot);
    registerLimb(tailPivot, 'tail', 0);

    mount = {
      singleWeaponPos: [0.36, -0.36, 0],
      twinWeaponPos: [0.16, -0.02, 0],
      backpackPos: [-0.62, 0.32, 0],
      sensorPos: [0.76, 0.88, 0],
      batteryPos: [-0.22, -0.22, 0],
      coolingPos: [-0.36, 0.44, 0],
      navPos: [0.06, 0.2, 1.66],
      baseHoverY: 1.84,
    };
  } else if (loadout.frameId === 'sic_heavy') {
    // -----------------------------------------------------------------------
    // 🪲 甲虫型・Ril重装カブト要塞（丸ドーム重甲殻＋お茶目な巨大角＋4本太脚）
    // -----------------------------------------------------------------------
    const carapace = addInkShell(
      new THREE.SphereGeometry(1.06, 26, 18, 0, Math.PI * 2, 0, Math.PI * 0.58),
      tealHullMat,
      inkOutlineMat,
      1.028,
    );
    carapace.scale.set(1.16, 0.82, 1.02);
    carapace.position.set(-0.08, 0.14, 0);

    const bellyHull = addInkShell(
      new THREE.SphereGeometry(1.02, 24, 14, 0, Math.PI * 2, Math.PI * 0.54, Math.PI * 0.46),
      creamShellMat,
      inkOutlineMat,
      1.028,
    );
    bellyHull.scale.set(1.14, 0.72, 1.0);
    bellyHull.position.set(-0.08, 0.14, 0);

    const seamBand = new THREE.Mesh(new THREE.TorusGeometry(1.04, 0.065, 10, 28), gunmetalMat);
    seamBand.rotation.x = Math.PI / 2;
    seamBand.scale.set(1.15, 1.01, 1);
    seamBand.position.set(-0.08, 0.1, 0);
    bodyGroup.add(carapace, bellyHull, seamBand);

    addRoundHatch(bodyGroup, -0.26, 0.96, 0, 0.34, 'y', creamShellMat, gunmetalMat, inkOutlineMat);
    addRilTopCrest(bodyGroup, 0.24, 0.92, 0, 0.78, tealHullMat, gunmetalMat, orangeRingMat, inkOutlineMat);

    // 前面Rilフェイスバイザー＋お茶目で堂々としたカブトムシ鍛造角！
    addRilFaceVisor(bodyGroup, 1.02, 0.24, 0, 0.72, 0.34, 0.07, gunmetalMat, rilFaceMat, inkOutlineMat);

    const hornGroup = new THREE.Group();
    hornGroup.position.set(0.76, 0.54, 0);
    const hornBase = addInkShell(new THREE.CylinderGeometry(0.18, 0.24, 0.24, 14), orangeRingMat, inkOutlineMat, 1.04);
    hornBase.rotation.z = -0.68;
    const hornShaft = makeTubePipe(
      [
        [0, 0, 0],
        [0.44, 0.14, 0],
        [0.86, 0.48, 0],
      ],
      0.13,
      steelMat,
    );
    const prongL = addInkShell(new THREE.CapsuleGeometry(0.075, 0.3, 8, 10), orangeRingMat, inkOutlineMat, 1.05);
    prongL.position.set(0.98, 0.62, -0.18);
    prongL.rotation.set(-0.45, 0, -0.6);
    const prongR = addInkShell(new THREE.CapsuleGeometry(0.075, 0.3, 8, 10), orangeRingMat, inkOutlineMat, 1.05);
    prongR.position.set(0.98, 0.62, 0.18);
    prongR.rotation.set(0.45, 0, -0.6);
    hornGroup.add(hornBase, hornShaft, prongL, prongR);
    bodyGroup.add(hornGroup);

    // 両側Ril大型オレンジドックリング＆後部丸燃料ドラム
    for (const side of [-1, 1]) {
      addRilSideRing(bodyGroup, 0.08, 0.22, side * 0.96, side, 0.36, creamShellMat, orangeRingMat, gunmetalMat, steelMat, inkOutlineMat, false);
      const drum = addInkShell(
        new THREE.CapsuleGeometry(0.24, 0.44, 10, 14),
        creamShellMat,
        inkOutlineMat,
        1.035,
      );
      drum.position.set(-1.12, 0.38, side * 0.46);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.04, 8, 16), orangeRingMat);
      band.rotation.x = Math.PI / 2;
      band.position.set(-1.12, 0.38, side * 0.46);
      bodyGroup.add(drum, band);
    }

    // 4本のどっしり丸重油圧ブーツ脚
    const heavyLegs: [number, number, number][] = [
      [0.54, -0.14, -0.82],
      [0.54, -0.14, 0.82],
      [-0.64, -0.14, -0.82],
      [-0.64, -0.14, 0.82],
    ];
    heavyLegs.forEach(([lx, ly, lz], idx) => {
      const side = lz < 0 ? -1 : 1;
      const legPivot = new THREE.Group();
      legPivot.position.set(lx, ly, lz);
      addMilitaryDrumJoint(legPivot, 0, 0, -side * 0.06, 0.24, 0.28, 'z', gunmetalMat, orangeRingMat);
      addBellowsJoint(legPivot, 0, -0.24, side * 0.16, 0.18, 3, 0.08, 'y', rubberMat);
      const thigh = addInkShell(makeChunkyBox(0.42, 0.44, 0.36, 0.1), creamShellMat, inkOutlineMat, 1.035);
      thigh.position.set(0, -0.5, side * 0.2);
      legPivot.add(thigh);
      addHydraulicPiston(legPivot, [0.16, -0.05, side * 0.06], [0.18, -0.84, side * 0.28], 0.065, 0.036, gunmetalMat, steelMat, orangeRingMat);
      addRilPodFoot(legPivot, 0, -0.96, side * 0.24, 0.3, tealHullMat, steelMat, gunmetalMat, inkOutlineMat);
      bodyGroup.add(legPivot);
      registerLimb(legPivot, 'heavyLeg', idx * Math.PI * 0.5);
    });

    mount = {
      singleWeaponPos: [0.44, 0.96, 0.58],
      twinWeaponPos: [0.24, 0.92, 0],
      backpackPos: [-1.18, 0.42, 0],
      sensorPos: [0.22, 1.06, 0],
      batteryPos: [-0.74, -0.34, 0],
      coolingPos: [-0.88, 0.68, 0],
      navPos: [0.06, 0.32, 1.24],
      baseHoverY: 1.88,
    };
  } else if (loadout.frameId === 'stealth_comp') {
    // -----------------------------------------------------------------------
    // 🦇 蝠翼型・Rilコウモリ偵察ロボ（まん丸黒ティール胴＋巨大オレンジ耳＋丸翼膜）
    // -----------------------------------------------------------------------
    const batBodyMat = makeMilitaryMat(isPlayer ? 0x325e57 : 0x5c3634, {
      roughness: 0.78,
      metalness: 0.18,
      texSet: textures.armorMetal,
      normalScale: 0.55,
      envMapIntensity: 0.5,
    });
    bodyMaterials.push(batBodyMat);

    const torsoTop = addInkShell(
      new THREE.SphereGeometry(0.56, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.54),
      creamShellMat,
      inkOutlineMat,
      1.032,
    );
    torsoTop.scale.set(1.06, 0.94, 0.92);
    torsoTop.position.set(0.06, 0.16, 0);
    const torsoBot = addInkShell(
      new THREE.SphereGeometry(0.56, 24, 14, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
      batBodyMat,
      inkOutlineMat,
      1.032,
    );
    torsoBot.scale.set(1.06, 0.94, 0.92);
    torsoBot.position.set(0.06, 0.16, 0);
    bodyGroup.add(torsoTop, torsoBot);

    // 大きな可愛いRilフェイスバイザー
    addRilFaceVisor(bodyGroup, 0.62, 0.22, 0, 0.56, 0.28, 0.06, gunmetalMat, rilFaceMat, inkOutlineMat);

    // ぴんと立った愛嬌たっぷりの巨大コウモリ耳（外ダークティール・内安全オレンジ！）
    for (const side of [-1, 1]) {
      const earPivot = new THREE.Group();
      earPivot.position.set(0.24, 0.56, side * 0.28);
      const earOuter = addInkShell(
        new THREE.ConeGeometry(0.24, 0.58, 14),
        batBodyMat,
        inkOutlineMat,
        1.045,
      );
      earOuter.position.set(0, 0.22, 0);
      earOuter.rotation.x = side * 0.22;
      earOuter.rotation.z = -0.14;
      const earInner = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 12), orangeRingMat);
      earInner.position.set(0.07, 0.2, side * 0.02);
      earInner.rotation.x = side * 0.22;
      earInner.rotation.z = -0.14;
      earPivot.add(earOuter, earInner);
      bodyGroup.add(earPivot);
      registerLimb(earPivot, 'antenna', side > 0 ? 0 : 1.2);
    }

    // 丸スカロップ付きの可愛いコウモリ翼＋オレンジ肩ドック
    for (const side of [-1, 1]) {
      const wingPivot = new THREE.Group();
      wingPivot.position.set(0.02, 0.2, side * 0.46);
      addRilSideRing(wingPivot, 0, 0, 0, side, 0.2, batBodyMat, orangeRingMat, gunmetalMat, steelMat, inkOutlineMat, false);

      const wingArm = addInkShell(
        new THREE.CapsuleGeometry(0.08, 1.26, 8, 12),
        gunmetalMat,
        inkOutlineMat,
        1.04,
      );
      wingArm.rotation.x = Math.PI / 2;
      wingArm.position.set(-0.08, 0.08, side * 0.72);
      wingArm.rotation.y = side * -0.18;

      const membrane = addInkShell(
        makeChunkyBox(0.86, 0.07, 1.32, 0.03),
        batBodyMat,
        inkOutlineMat,
        1.028,
      );
      membrane.position.set(-0.28, 0.02, side * 0.86);
      membrane.rotation.y = side * -0.22;

      const tipCap = addInkShell(new THREE.SphereGeometry(0.11, 12, 10), orangeRingMat, inkOutlineMat, 1.05);
      tipCap.position.set(-0.18, 0.08, side * 1.44);
      wingPivot.add(wingArm, membrane, tipCap);
      bodyGroup.add(wingPivot);
      registerLimb(wingPivot, side < 0 ? 'batWingL' : 'batWingR', 0);

      // ちんまり可愛いぶら下がりドーム足
      addRilPodFoot(bodyGroup, -0.08, -0.5, side * 0.26, 0.18, tealHullMat, steelMat, gunmetalMat, inkOutlineMat);
    }

    mount = {
      singleWeaponPos: [0.36, -0.28, 0],
      twinWeaponPos: [0.14, -0.08, 0],
      backpackPos: [-0.66, 0.2, 0],
      sensorPos: [0.24, 0.72, 0],
      batteryPos: [-0.26, -0.22, 0],
      coolingPos: [-0.42, 0.34, 0],
      navPos: [-0.14, 0.2, 1.62],
      baseHoverY: 1.72,
    };
  } else if (loadout.frameId === 'gyro_frame') {
    // -----------------------------------------------------------------------
    // 🕷 蜘蛛型・Rilスフィア多脚タンク（まん丸Ril本体そのまま＋6本ぷっくりクモ脚！）
    // -----------------------------------------------------------------------
    // Ril（リル）正面写真そのままのまん丸球体ボディ（上クリーム／下ティール／中央黒溝）
    const upperDome = addInkShell(
      new THREE.SphereGeometry(0.82, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
      creamShellMat,
      inkOutlineMat,
      1.028,
    );
    upperDome.position.set(0, 0.36, 0);
    const lowerDome = addInkShell(
      new THREE.SphereGeometry(0.82, 28, 16, 0, Math.PI * 2, Math.PI * 0.53, Math.PI * 0.47),
      tealHullMat,
      inkOutlineMat,
      1.028,
    );
    lowerDome.position.set(0, 0.36, 0);
    const equatorRing = new THREE.Mesh(new THREE.TorusGeometry(0.825, 0.036, 8, 28), gunmetalMat);
    equatorRing.rotation.x = Math.PI / 2;
    equatorRing.position.set(0, 0.28, 0);
    bodyGroup.add(upperDome, lowerDome, equatorRing);

    // 大きなにっこりRilピクセル目バイザー＋頭頂ティール放熱クレスト＋オレンジアンテナ
    addRilFaceVisor(bodyGroup, 0.74, 0.46, 0, 0.74, 0.38, 0.08, gunmetalMat, rilFaceMat, inkOutlineMat);
    addRilTopCrest(bodyGroup, 0.0, 1.15, 0, 0.92, tealHullMat, gunmetalMat, orangeRingMat, inkOutlineMat);

    // 両側面のRil象徴オレンジリング（左：多機能収納ハッチ／右：武装ドック）
    addRilSideRing(bodyGroup, 0.02, 0.42, -0.76, -1, 0.34, tealHullMat, orangeRingMat, gunmetalMat, steelMat, inkOutlineMat, false);
    addRilSideRing(bodyGroup, 0.02, 0.42, 0.76, 1, 0.34, tealHullMat, orangeRingMat, gunmetalMat, steelMat, inkOutlineMat, true);

    // 背面の可愛いタチコマ風丸型ユーティリティポッド＋中央回転ジャイロリング
    const rearPod = addInkShell(new THREE.SphereGeometry(0.46, 20, 14), tealHullMat, inkOutlineMat, 1.032);
    rearPod.scale.set(1.1, 0.9, 0.94);
    rearPod.position.set(-0.92, 0.36, 0);
    const gyroRing = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.06, 10, 24), orangeRingMat);
    gyroRing.rotation.x = Math.PI / 2;
    gyroRing.position.set(0, -0.26, 0);
    rotorMeshes.push(gyroRing);
    bodyGroup.add(rearPod, gyroRing);

    // 6本のぷっくり可愛い丸関節多脚＋丸ゴム足先
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const legRoot = new THREE.Group();
      legRoot.position.set(Math.cos(ang) * 0.56, -0.22, Math.sin(ang) * 0.56);
      legRoot.rotation.y = -ang;

      const hip = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), gunmetalMat);
      const femur = addInkShell(new THREE.CapsuleGeometry(0.095, 0.52, 8, 12), creamShellMat, inkOutlineMat, 1.045);
      femur.position.set(0.32, 0.06, 0);
      femur.rotation.z = 1.24;
      const knee = addInkShell(new THREE.SphereGeometry(0.13, 12, 10), orangeRingMat, inkOutlineMat, 1.05);
      knee.position.set(0.64, 0.16, 0);
      const tibia = addInkShell(new THREE.CapsuleGeometry(0.085, 0.86, 8, 12), tealHullMat, inkOutlineMat, 1.045);
      tibia.position.set(0.84, -0.34, 0);
      tibia.rotation.z = 0.24;
      const foot = addInkShell(new THREE.SphereGeometry(0.14, 12, 10), rubberMat, inkOutlineMat, 1.05);
      foot.position.set(0.96, -0.84, 0);
      legRoot.add(hip, femur, knee, tibia, foot);

      bodyGroup.add(legRoot);
      registerLimb(legRoot, 'spiderLeg', i * (Math.PI / 3));
    }

    mount = {
      singleWeaponPos: [0.34, 0.42, 0.94],
      twinWeaponPos: [0.22, 0.96, 0],
      backpackPos: [-1.18, 0.44, 0],
      sensorPos: [0.0, 1.3, 0],
      batteryPos: [-0.88, -0.02, 0],
      coolingPos: [-0.84, 0.72, 0],
      navPos: [0.0, 0.42, 1.08],
      baseHoverY: 1.92,
    };
  } else if (loadout.frameId === 'orbital_ti') {
    // -----------------------------------------------------------------------
    // 🪽 機神型・Rilアストロ軌道人型（丸宇宙服ボディ＋Ril笑顔バイザー＋4基ロケット翼ポッド）
    // -----------------------------------------------------------------------
    const torsoTop = addInkShell(
      new THREE.SphereGeometry(0.62, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
      creamShellMat,
      inkOutlineMat,
      1.03,
    );
    torsoTop.scale.set(0.95, 1.06, 1.04);
    torsoTop.position.set(0, 0.4, 0);
    const torsoBot = addInkShell(
      new THREE.SphereGeometry(0.62, 24, 14, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48),
      tealHullMat,
      inkOutlineMat,
      1.03,
    );
    torsoBot.scale.set(0.95, 1.06, 1.04);
    torsoBot.position.set(0, 0.4, 0);
    const chestBadge = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.08, 16), orangeRingMat);
    chestBadge.rotation.z = Math.PI / 2;
    chestBadge.position.set(0.56, 0.36, 0);
    const waistRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.08, 8, 20), gunmetalMat);
    waistRing.rotation.x = Math.PI / 2;
    waistRing.position.set(0, -0.18, 0);
    bodyGroup.add(torsoTop, torsoBot, chestBadge, waistRing);

    // 大きなまん丸レトロ宇宙ヘルメット＋Rilにっこりピクセル目！
    const head = new THREE.Group();
    head.position.set(0.06, 1.28, 0);
    const helmetTop = addInkShell(
      new THREE.SphereGeometry(0.52, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
      creamShellMat,
      inkOutlineMat,
      1.032,
    );
    const helmetBot = addInkShell(
      new THREE.SphereGeometry(0.52, 24, 14, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48),
      tealHullMat,
      inkOutlineMat,
      1.032,
    );
    head.add(helmetTop, helmetBot);
    addRilFaceVisor(head, 0.47, 0.03, 0, 0.56, 0.3, 0.065, gunmetalMat, rilFaceMat, inkOutlineMat);
    addRilTopCrest(head, 0.0, 0.5, 0, 0.72, tealHullMat, gunmetalMat, orangeRingMat, inkOutlineMat);
    for (const side of [-1, 1]) {
      addRilSideRing(head, 0, 0, side * 0.45, side, 0.19, tealHullMat, orangeRingMat, gunmetalMat, steelMat, inkOutlineMat, false);
    }
    bodyGroup.add(head);

    // 両肩オレンジリング＋丸っこい宇宙腕（左：精密多機能ハンド／右：武装マウント）
    for (const side of [-1, 1]) {
      const armPivot = new THREE.Group();
      armPivot.position.set(0.04, 0.58, side * 0.68);
      addRilSideRing(armPivot, 0, 0, side * 0.06, side, 0.24, tealHullMat, orangeRingMat, gunmetalMat, steelMat, inkOutlineMat, side > 0);
      const upper = addInkShell(new THREE.CapsuleGeometry(0.13, 0.34, 8, 12), creamShellMat, inkOutlineMat, 1.04);
      upper.position.set(0.14, -0.26, side * 0.14);
      upper.rotation.z = 0.4;
      armPivot.add(upper);
      if (side < 0) {
        addRilMultiToolClaw(armPivot, 0.3, -0.44, side * 0.14, gunmetalMat, steelMat, orangeRingMat, inkOutlineMat, 0.92);
      } else {
        const fore = addInkShell(new THREE.CapsuleGeometry(0.13, 0.3, 8, 12), tealHullMat, inkOutlineMat, 1.04);
        fore.rotation.z = Math.PI / 2;
        fore.position.set(0.36, -0.42, side * 0.14);
        armPivot.add(fore);
      }
      bodyGroup.add(armPivot);
      registerLimb(armPivot, side < 0 ? 'armL' : 'armR', 0);
    }

    // 4基の鳥山レトロ・ロケット翼ポッド（クリーム弾頭＋ティール胴＋安全オレンジ帯）
    const binderConfigs: [AnimatedLimbKind, number, number, number][] = [
      ['binderUL', 0.86, -0.62, 0.42],
      ['binderUR', 0.86, 0.62, 0.42],
      ['binderLL', 0.04, -0.58, -0.32],
      ['binderLR', 0.04, 0.58, -0.32],
    ];
    for (const [kind, by, bz, tiltX] of binderConfigs) {
      const side = bz < 0 ? -1 : 1;
      const bPivot = new THREE.Group();
      bPivot.position.set(-0.54, by, bz);
      const pod = addInkShell(new THREE.CapsuleGeometry(0.2, 0.82, 10, 14), creamShellMat, inkOutlineMat, 1.038);
      pod.rotation.z = Math.PI / 2;
      pod.position.set(-0.46, 0.04, side * 0.24);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.045, 8, 16), orangeRingMat);
      band.rotation.y = Math.PI / 2;
      band.position.set(-0.22, 0.04, side * 0.24);
      const tailRing = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.22, 14), tealHullMat);
      tailRing.rotation.z = Math.PI / 2;
      tailRing.position.set(-0.88, 0.04, side * 0.24);
      bPivot.rotation.set(side * tiltX, side * -0.22, 0);
      bPivot.add(pod, band, tailRing);
      bodyGroup.add(bPivot);
      registerLimb(bPivot, kind, 0);
    }

    // ぷっくり宇宙ブーツ二足
    for (const side of [-1, 1]) {
      const legPivot = new THREE.Group();
      legPivot.position.set(0.0, -0.24, side * 0.34);
      const thigh = addInkShell(new THREE.CapsuleGeometry(0.16, 0.34, 8, 12), creamShellMat, inkOutlineMat, 1.04);
      thigh.position.set(0.02, -0.28, 0);
      addBellowsJoint(legPivot, 0.02, -0.56, 0, 0.14, 3, 0.06, 'y', rubberMat);
      const shin = addInkShell(new THREE.CapsuleGeometry(0.17, 0.38, 8, 12), tealHullMat, inkOutlineMat, 1.04);
      shin.position.set(0.0, -0.86, 0);
      const boot = addInkShell(makeChunkyBox(0.56, 0.26, 0.34, 0.11), creamShellMat, inkOutlineMat, 1.038);
      boot.position.set(0.12, -1.16, 0);
      const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), orangeRingMat);
      toeCap.position.set(0.36, -1.16, 0);
      legPivot.add(thigh, shin, boot, toeCap);
      bodyGroup.add(legPivot);
      registerLimb(legPivot, side < 0 ? 'legL' : 'legR', 0);
    }

    mount = {
      singleWeaponPos: [0.46, 0.16, 0.86],
      twinWeaponPos: [0.16, 0.88, 0],
      backpackPos: [-0.62, 0.42, 0],
      sensorPos: [0.06, 1.72, 0],
      batteryPos: [-0.52, -0.02, 0],
      coolingPos: [-0.64, 0.68, 0],
      navPos: [-0.28, 0.56, 1.04],
      baseHoverY: 2.06,
    };
  } else {
    // -----------------------------------------------------------------------
    // 🤖 人型・汎用二足フレーム（alli_std — 初期主人公機「Ril-Walker」！）
    // Ril（リル）正面＆両手写真への最大オマージュ：
    // ぷっくり丸いクリーム×ティール胴体＋大きなにっこり黄色ピクセル目＋
    // 両側面安全オレンジリング（右：精密武装展開／左：多機能ハンド＆丸盾）＋可愛い二足ブーツ！
    // -----------------------------------------------------------------------
    const bodyTop = addInkShell(
      new THREE.SphereGeometry(0.84, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
      creamShellMat,
      inkOutlineMat,
      1.028,
    );
    bodyTop.scale.set(0.96, 1.02, 1.02);
    bodyTop.position.set(0, 0.38, 0);

    const bodyBot = addInkShell(
      new THREE.SphereGeometry(0.84, 28, 16, 0, Math.PI * 2, Math.PI * 0.53, Math.PI * 0.47),
      tealHullMat,
      inkOutlineMat,
      1.028,
    );
    bodyBot.scale.set(0.96, 1.02, 1.02);
    bodyBot.position.set(0, 0.38, 0);

    // クリームとティールをキリッと引き締める中央黒シームバンド＋小リベット
    const waistSeam = new THREE.Mesh(new THREE.TorusGeometry(0.835, 0.032, 8, 28), gunmetalMat);
    waistSeam.rotation.x = Math.PI / 2;
    waistSeam.scale.set(0.96, 1.02, 1);
    waistSeam.position.set(0, 0.28, 0);
    bodyGroup.add(bodyTop, bodyBot, waistSeam);

    // 正面の愛嬌たっぷりRilドットマトリクスLEDフェイスモニター！
    addRilFaceVisor(bodyGroup, 0.74, 0.46, 0, 0.78, 0.4, 0.085, gunmetalMat, rilFaceMat, inkOutlineMat);

    // 頭頂のティール放熱ルーバープレート＋オレンジ先端ミニアンテナ
    addRilTopCrest(bodyGroup, 0.0, 1.2, 0, 0.96, tealHullMat, gunmetalMat, orangeRingMat, inkOutlineMat);

    // 左側面：Rilオレンジ多機能ハンドドック → 精密3本爪マニピュレータ＋可愛い丸盾
    const leftArm = new THREE.Group();
    leftArm.position.set(0.02, 0.4, -0.82);
    addRilSideRing(leftArm, 0, 0, 0, -1, 0.34, tealHullMat, orangeRingMat, gunmetalMat, steelMat, inkOutlineMat, true);
    const leftJoint = addInkShell(new THREE.CapsuleGeometry(0.11, 0.24, 8, 12), gunmetalMat, inkOutlineMat, 1.04);
    leftJoint.rotation.z = Math.PI / 2;
    leftJoint.position.set(0.2, -0.06, -0.2);
    leftArm.add(leftJoint);
    addRilMultiToolClaw(leftArm, 0.38, -0.06, -0.22, gunmetalMat, steelMat, orangeRingMat, inkOutlineMat, 0.95);
    // 左腕外側にちょこんと備えた丸リベット小盾
    const miniShield = addInkShell(new THREE.CylinderGeometry(0.32, 0.34, 0.08, 20), creamShellMat, inkOutlineMat, 1.04);
    miniShield.rotation.x = Math.PI / 2;
    miniShield.position.set(0.28, -0.06, -0.4);
    const shieldBoss = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), orangeRingMat);
    shieldBoss.scale.set(1, 1, 0.5);
    shieldBoss.position.set(0.28, -0.06, -0.45);
    leftArm.add(miniShield, shieldBoss);
    bodyGroup.add(leftArm);
    registerLimb(leftArm, 'armL', 0);

    // 右側面：Rilオレンジ・コンバインド武装ハンドドック（ここから装備武器を展開！）
    const rightArm = new THREE.Group();
    rightArm.position.set(0.02, 0.4, 0.82);
    addRilSideRing(rightArm, 0, 0, 0, 1, 0.34, tealHullMat, orangeRingMat, gunmetalMat, steelMat, inkOutlineMat, true);
    const rightDock = addInkShell(new THREE.CylinderGeometry(0.16, 0.19, 0.32, 16), gunmetalMat, inkOutlineMat, 1.04);
    rightDock.rotation.z = Math.PI / 2;
    rightDock.position.set(0.24, 0, 0.18);
    const rightBand = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.036, 8, 16), orangeRingMat);
    rightBand.rotation.y = Math.PI / 2;
    rightBand.position.set(0.28, 0, 0.18);
    rightArm.add(rightDock, rightBand);
    bodyGroup.add(rightArm);
    registerLimb(rightArm, 'armR', 0);

    // 背面：丸みのある整備バックパック＋短いマフラー排気管2本
    const backPack = addInkShell(makeChunkyBox(0.46, 0.62, 0.72, 0.14), tealHullMat, inkOutlineMat, 1.032);
    backPack.position.set(-0.88, 0.44, 0);
    bodyGroup.add(backPack);
    addRoundHatch(bodyGroup, -1.1, 0.44, 0, 0.2, 'x', creamShellMat, gunmetalMat, inkOutlineMat);
    for (const side of [-1, 1]) {
      addExhaustStack(bodyGroup, -0.9, 0.72, side * 0.24, 0.42, 0.055, steelMat, sootMat, 0.24);
    }

    // 下部：Rilの丸ドーム足を進化させた愛嬌たっぷり短足二足ブーツ！
    for (const side of [-1, 1]) {
      const legPivot = new THREE.Group();
      legPivot.position.set(0.0, -0.34, side * 0.38);

      const hipCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.16, 16), steelMat);
      hipCollar.position.set(0, -0.04, 0);
      addBellowsJoint(legPivot, 0, -0.24, 0, 0.145, 3, 0.065, 'y', rubberMat);
      const shin = addInkShell(new THREE.CapsuleGeometry(0.16, 0.24, 8, 14), creamShellMat, inkOutlineMat, 1.04);
      shin.position.set(0, -0.48, 0);
      const ankleBand = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.036, 8, 16), orangeRingMat);
      ankleBand.rotation.x = Math.PI / 2;
      ankleBand.position.set(0, -0.62, 0);

      // ぷっくり丸いティール＆クリームの二足ブーツ
      const boot = addInkShell(makeChunkyBox(0.56, 0.28, 0.38, 0.13), tealHullMat, inkOutlineMat, 1.038);
      boot.position.set(0.1, -0.82, 0);
      const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), creamShellMat);
      toeCap.scale.set(1.0, 0.85, 1.0);
      toeCap.position.set(0.32, -0.83, 0);
      const sole = new THREE.Mesh(makeChunkyBox(0.52, 0.08, 0.34, 0.03), rubberMat);
      sole.position.set(0.1, -0.96, 0);

      legPivot.add(hipCollar, shin, ankleBand, boot, toeCap, sole);
      bodyGroup.add(legPivot);
      registerLimb(legPivot, side < 0 ? 'legL' : 'legR', 0);
    }

    mount = {
      singleWeaponPos: [0.36, 0.4, 1.02],
      twinWeaponPos: [0.16, 0.84, 0],
      backpackPos: [-1.02, 0.44, 0],
      sensorPos: [0.0, 1.36, 0],
      batteryPos: [-0.88, 0.04, 0],
      coolingPos: [-0.86, 0.76, 0],
      navPos: [0.0, 0.42, 1.12],
      baseHoverY: 1.94,
    };
  }

  const baseHoverY = mount.baseHoverY;

  // 両舷ナビストロボ（控えめな赤緑航空灯）
  const portMat = new THREE.MeshBasicMaterial({ color: 0xd9534f });
  const stbdMat = new THREE.MeshBasicMaterial({ color: 0x5cb874 });
  navStrobeMaterials.push(portMat, stbdMat);
  const navGeo = new THREE.SphereGeometry(0.068, 8, 8);
  const portLight = new THREE.Mesh(navGeo, portMat);
  portLight.position.set(mount.navPos[0], mount.navPos[1], -mount.navPos[2]);
  const stbdLight = new THREE.Mesh(navGeo, stbdMat);
  stbdLight.position.set(mount.navPos[0], mount.navPos[1], mount.navPos[2]);
  bodyGroup.add(portLight, stbdLight);

  // =========================================================================
  // 2. 推進・バックパックユニット（6種すべて丸型Rilヴィンテージ造形）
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

  const packCore = addInkShell(makeChunkyBox(0.42, 0.48, 0.64, 0.12), oliveSubMat, inkOutlineMat, 1.038);
  packGroup.add(packCore);

  if (loadout.propulsorId === 'triblade_carbon') {
    for (const side of [-1, 1]) {
      const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.82, 10), gunmetalMat);
      boom.rotation.x = Math.PI / 2;
      boom.position.set(-0.08, 0.34, side * 0.5);
      const guard = addInkShell(new THREE.TorusGeometry(0.32, 0.042, 8, 20), orangeRingMat, inkOutlineMat, 1.04);
      guard.rotation.x = Math.PI / 2;
      guard.position.set(-0.1, 0.38, side * 0.84);
      const rotorHub = new THREE.Group();
      rotorHub.position.set(-0.1, 0.4, side * 0.84);
      rotorHub.userData.reverseSpin = side > 0;
      const bladeA = new THREE.Mesh(makeChunkyBox(0.54, 0.025, 0.09, 0.01), steelMat);
      const bladeB = new THREE.Mesh(makeChunkyBox(0.09, 0.025, 0.54, 0.01), steelMat);
      rotorHub.add(bladeA, bladeB);
      rotorMeshes.push(rotorHub);
      packGroup.add(boom, guard, rotorHub);
    }
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.24, 14), gunmetalMat);
    bell.rotation.z = Math.PI / 2;
    bell.position.set(-0.28, -0.06, 0);
    const plume = makePlumeMesh(plumeColor, 0.14, 0.85);
    plume.position.set(-0.4, -0.06, 0);
    thrustPlumes.push(plume);
    packGroup.add(bell, plume);
  } else if (loadout.propulsorId === 'coaxial_contra') {
    for (const side of [-1, 1]) {
      const duct = addInkShell(new THREE.CylinderGeometry(0.3, 0.32, 0.44, 18), tealHullMat, inkOutlineMat, 1.038);
      duct.rotation.z = Math.PI / 2;
      duct.position.set(-0.2, 0.08, side * 0.48);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.042, 8, 20), orangeRingMat);
      lip.rotation.y = Math.PI / 2;
      lip.position.set(-0.42, 0.08, side * 0.48);
      const fan = new THREE.Group();
      fan.position.set(-0.22, 0.08, side * 0.48);
      fan.rotation.z = Math.PI / 2;
      fan.userData.reverseSpin = side > 0;
      const fb1 = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.03, 0.075), steelMat);
      const fb2 = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.03, 0.46), steelMat);
      fan.add(fb1, fb2);
      rotorMeshes.push(fan);
      const plume = makePlumeMesh(plumeColor, 0.16, 1.02);
      plume.position.set(-0.46, 0.08, side * 0.48);
      thrustPlumes.push(plume);
      packGroup.add(duct, lip, fan, plume);
    }
  } else if (loadout.propulsorId === 'ducted_quad_fan') {
    for (const side of [-1, 1]) {
      const pod = addInkShell(new THREE.CapsuleGeometry(0.24, 0.66, 10, 16), creamShellMat, inkOutlineMat, 1.038);
      pod.rotation.z = Math.PI / 2;
      pod.position.set(-0.2, 0.1, side * 0.54);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.04, 8, 18), orangeRingMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(0.08, 0.1, side * 0.54);
      const plume = makePlumeMesh(plumeColor, 0.17, 1.2);
      plume.position.set(-0.68, 0.1, side * 0.54);
      thrustPlumes.push(plume);
      packGroup.add(pod, ring, plume);
    }
  } else if (loadout.propulsorId === 'vector_nozzle_3d') {
    for (const side of [-1, 1]) {
      const jet = addInkShell(new THREE.CylinderGeometry(0.2, 0.25, 0.92, 16), tealHullMat, inkOutlineMat, 1.038);
      jet.rotation.z = Math.PI / 2;
      jet.position.set(-0.28, 0.06, side * 0.44);
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.26, 14), sootMat);
      noz.rotation.z = Math.PI / 2;
      noz.position.set(-0.84, 0.06, side * 0.44);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.042, 8, 16), orangeRingMat);
      collar.rotation.y = Math.PI / 2;
      collar.position.set(-0.56, 0.06, side * 0.44);
      const plume = makePlumeMesh(0xf08c38, 0.2, 1.5);
      plume.position.set(-0.98, 0.06, side * 0.44);
      thrustPlumes.push(plume);
      packGroup.add(jet, noz, collar, plume);
    }
  } else if (loadout.propulsorId === 'impeller_rcs_pack') {
    for (const side of [-1, 1]) {
      const pylon = new THREE.Mesh(makeChunkyBox(0.22, 0.14, 0.52, 0.05), gunmetalMat);
      pylon.position.set(0.0, 0.18, side * 0.42);
      const nacelle = addInkShell(new THREE.CapsuleGeometry(0.22, 0.48, 8, 14), creamShellMat, inkOutlineMat, 1.038);
      nacelle.rotation.z = Math.PI / 2 + 0.22;
      nacelle.position.set(-0.08, 0.22, side * 0.72);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.04, 8, 16), orangeRingMat);
      band.rotation.y = Math.PI / 2;
      band.position.set(0.04, 0.25, side * 0.72);
      const plume = makePlumeMesh(plumeColor, 0.17, 1.15);
      plume.position.set(-0.48, 0.14, side * 0.72);
      thrustPlumes.push(plume);
      packGroup.add(pylon, nacelle, band, plume);
    }
  } else {
    // ion_grid_emitter — カプセル風レトロ丸ポッドバーニア
    for (const side of [-1, 1]) {
      const pod = addInkShell(new THREE.SphereGeometry(0.28, 16, 12), creamShellMat, inkOutlineMat, 1.04);
      pod.scale.set(1.24, 0.88, 0.9);
      pod.position.set(-0.22, 0.08, side * 0.44);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.042, 8, 16), orangeRingMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(-0.52, 0.08, side * 0.44);
      const plume = makePlumeMesh(0xf2ca63, 0.17, 1.32);
      plume.position.set(-0.56, 0.08, side * 0.44);
      thrustPlumes.push(plume);
      packGroup.add(pod, ring, plume);
    }
  }

  for (const side of [-1, 1]) {
    const rcsPod = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.18, 10), gunmetalMat);
    rcsPod.rotation.x = Math.PI / 2;
    rcsPod.position.set(-0.1, 0.0, side * 0.42);
    const rcsPlume = makeRcsPlumeMesh(side);
    rcsPlume.position.set(-0.1, 0.0, side * 0.5);
    if (side < 0) rcsLeftPlumes.push(rcsPlume);
    else rcsRightPlumes.push(rcsPlume);
    packGroup.add(rcsPod, rcsPlume);
  }

  // =========================================================================
  // 3. センサー（5種）＋ 姿勢制御アビオニクス装飾（5種）
  // =========================================================================
  const sensorGroup = new THREE.Group();
  sensorGroup.position.set(mount.sensorPos[0], mount.sensorPos[1], mount.sensorPos[2]);
  bodyGroup.add(sensorGroup);

  if (loadout.sensorId === 'laser_designator') {
    const turret = new THREE.Group();
    const drum = addInkShell(new THREE.CylinderGeometry(0.2, 0.22, 0.22, 16), gunmetalMat, inkOutlineMat, 1.045);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), orangeRingMat);
    cap.position.y = 0.1;
    const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.07, 16), lensGlowMat);
    turret.add(drum, cap, eye);
    rotorMeshes.push(turret);
    sensorGroup.add(turret);
  } else if (loadout.sensorId === 'aesa_radar') {
    const dish = addInkShell(new THREE.CylinderGeometry(0.32, 0.24, 0.14, 18), creamShellMat, inkOutlineMat, 1.04);
    dish.rotation.z = -0.3;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.036, 8, 18), orangeRingMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.06;
    sensorGroup.add(dish, rim);
  } else if (loadout.sensorId === 'neural_fcs') {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.22, 10), gunmetalMat);
    const dome = addInkShell(new THREE.SphereGeometry(0.18, 14, 12), orangeRingMat, inkOutlineMat, 1.05);
    dome.position.y = 0.18;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.034, 8, 18), steelMat);
    ring.position.y = 0.18;
    rotorMeshes.push(ring);
    sensorGroup.add(mast, dome, ring);
  } else if (loadout.sensorId === 'flir_wide') {
    const pod = addInkShell(new THREE.SphereGeometry(0.19, 16, 14), tealHullMat, inkOutlineMat, 1.045);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), lensGlowMat);
    lens.position.set(0.14, 0, 0);
    sensorGroup.add(pod, lens);
  } else {
    const box = addInkShell(makeChunkyBox(0.22, 0.16, 0.34, 0.05), gunmetalMat, inkOutlineMat, 1.045);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), lensGlowMat);
    eye.position.set(0.11, 0, 0);
    sensorGroup.add(box, eye);
  }

  if (loadout.avionicsId === 'cmg_stabilizer') {
    const cmgRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 8, 22), orangeRingMat);
    cmgRing.rotation.x = Math.PI / 2;
    cmgRing.position.set(0, 0.38, 0);
    rotorMeshes.push(cmgRing);
    packGroup.add(cmgRing);
  } else if (loadout.avionicsId === 'neural_fbw' || loadout.avionicsId === 'ring_laser_gyro') {
    for (const side of [-1, 1]) {
      addWhipAntenna(packGroup, -0.06, 0.3, side * 0.32, 0.52, gunmetalMat, orangeRingMat);
    }
  }

  // =========================================================================
  // 4. バッテリー／燃料タンク（5種）＋ 冷却放熱装置（5種）
  // =========================================================================
  const battGroup = new THREE.Group();
  battGroup.position.set(mount.batteryPos[0], mount.batteryPos[1], mount.batteryPos[2]);
  bodyGroup.add(battGroup);

  if (loadout.batteryId === 'flywheel_sc_pwr') {
    const drum = addInkShell(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 18), gunmetalMat, inkOutlineMat, 1.04);
    drum.rotation.z = Math.PI / 2;
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.05, 8, 20), orangeRingMat);
    wheel.rotation.y = Math.PI / 2;
    wheel.position.x = -0.14;
    rotorMeshes.push(wheel);
    battGroup.add(drum, wheel);
  } else if (loadout.batteryId === 'fuel_cell_hb') {
    for (const side of [-1, 1]) {
      const tank = addInkShell(new THREE.CapsuleGeometry(0.15, 0.44, 10, 14), creamShellMat, inkOutlineMat, 1.04);
      tank.position.set(-0.16, 0, side * 0.3);
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.028, 6, 14), orangeRingMat);
      strap.rotation.x = Math.PI / 2;
      strap.position.set(-0.16, 0, side * 0.3);
      battGroup.add(tank, strap);
    }
  } else if (loadout.batteryId === 'supercap_burst') {
    for (const side of [-1, 1]) {
      const cap = addInkShell(new THREE.CapsuleGeometry(0.13, 0.4, 8, 12), steelMat, inkOutlineMat, 1.04);
      cap.position.set(-0.14, 0, side * 0.26);
      battGroup.add(cap);
    }
  } else {
    const pack = addInkShell(makeChunkyBox(0.28, 0.34, 0.5, 0.06), creamShellMat, inkOutlineMat, 1.04);
    pack.position.set(-0.14, 0, 0);
    battGroup.add(pack);
  }

  const coolGroup = new THREE.Group();
  coolGroup.position.set(mount.coolingPos[0], mount.coolingPos[1], mount.coolingPos[2]);
  bodyGroup.add(coolGroup);

  if (loadout.coolingId === 'phase_radiator_wing') {
    const radMat = makeMilitaryMat(0x8a958d, { roughness: 0.62, metalness: 0.4 });
    thermalMaterials.push(radMat);
    for (const side of [-1, 1]) {
      const wing = addInkShell(makeChunkyBox(0.82, 0.08, 0.48, 0.03), radMat, inkOutlineMat, 1.035);
      wing.position.set(-0.22, 0.14, side * 0.64);
      wing.rotation.x = side * 0.38;
      coolGroup.add(wing);
    }
  } else if (loadout.coolingId === 'pcm_thermal_sink') {
    const finMat = makeMilitaryMat(0x707672, { roughness: 0.56, metalness: 0.54 });
    thermalMaterials.push(finMat);
    for (let i = -2; i <= 2; i++) {
      const fin = new THREE.Mesh(makeChunkyBox(0.56, 0.24, 0.055, 0.02), finMat);
      fin.position.set(-0.16, 0.08, i * 0.15);
      coolGroup.add(fin);
    }
  } else if (loadout.coolingId === 'micro_liquid_loop') {
    const coolantMat = makeMilitaryMat(0x4b7c75, { roughness: 0.58, metalness: 0.42 });
    thermalMaterials.push(coolantMat);
    for (const side of [-1, 1]) {
      const rad = addInkShell(makeChunkyBox(0.34, 0.24, 0.22, 0.05), coolantMat, inkOutlineMat, 1.04);
      rad.position.set(-0.2, 0.04, side * 0.36);
      coolGroup.add(rad);
    }
  } else if (loadout.coolingId === 'cu_vapor_chamber') {
    const cuSink = makeMilitaryMat(0xb37442, { roughness: 0.5, metalness: 0.58 });
    thermalMaterials.push(cuSink);
    const plate = addInkShell(makeChunkyBox(0.52, 0.14, 0.58, 0.04), cuSink, inkOutlineMat, 1.04);
    plate.position.set(-0.12, 0.08, 0);
    coolGroup.add(plate);
  } else {
    const heatMat = makeMilitaryMat(0x636866, { roughness: 0.62, metalness: 0.5 });
    thermalMaterials.push(heatMat);
    for (const side of [-1, 1]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.52, 10), heatMat);
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(-0.12, 0.08, side * 0.24);
      coolGroup.add(pipe);
    }
  }

  // =========================================================================
  // 5. Ril右コンバインド・ハンド仕様の精密16種武装
  //    （6連ガトリング／3本爪電撃ユニット／オレンジ・カプセル弾頭／ドラム弾倉）
  // =========================================================================
  const weaponGroup = new THREE.Group();
  const isTwinPod = TWIN_POD_WEAPONS.has(loadout.weaponId);
  const wPos = isTwinPod ? mount.twinWeaponPos : mount.singleWeaponPos;
  const baseWeaponX = wPos[0];
  weaponGroup.position.set(wPos[0], wPos[1], wPos[2]);
  bodyGroup.add(weaponGroup);

  const weaponDef = WEAPONS[loadout.weaponId];
  const weaponAccent = new THREE.Color(weaponDef.color).getHex();

  let muzzleX = 1.85;
  switch (loadout.weaponId) {
    case 'autocannon_20': {
      // Rilの機関銃＆ドラム弾倉風コンパクト重機関砲
      const shroud = addInkShell(makeChunkyBox(1.06, 0.3, 0.36, 0.08), gunmetalMat, inkOutlineMat, 1.035);
      shroud.position.set(0.56, 0, 0);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.04, 8, 16), orangeRingMat);
      collar.rotation.y = Math.PI / 2;
      collar.position.set(0.92, 0, 0);
      const jacket = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.64, 14), tealHullMat);
      jacket.rotation.z = Math.PI / 2;
      jacket.position.set(1.18, 0, 0);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.082, 1.24, 14), steelMat);
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(1.28, 0, 0);
      const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.2, 12), sootMat);
      brake.rotation.z = Math.PI / 2;
      brake.position.set(1.86, 0, 0);
      const ammoDrum = addInkShell(new THREE.CylinderGeometry(0.24, 0.24, 0.26, 16), creamShellMat, inkOutlineMat, 1.04);
      ammoDrum.rotation.x = Math.PI / 2;
      ammoDrum.position.set(0.54, -0.06, 0.32);
      const drumCap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.28, 12), orangeRingMat);
      drumCap.rotation.x = Math.PI / 2;
      drumCap.position.set(0.54, -0.06, 0.32);
      weaponGroup.add(shroud, collar, jacket, barrel, brake, ammoDrum, drumCap);
      muzzleX = 1.98;
      break;
    }
    case 'burst_127': {
      const receiver = addInkShell(makeChunkyBox(1.02, 0.28, 0.32, 0.07), gunmetalMat, inkOutlineMat, 1.035);
      receiver.position.set(0.56, 0, 0);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.31, 0.35), orangeRingMat);
      band.position.set(0.84, 0, 0);
      const longBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.078, 1.76, 14), steelMat);
      longBarrel.rotation.z = Math.PI / 2;
      longBarrel.position.set(1.42, 0, 0);
      const scope = addInkShell(new THREE.CylinderGeometry(0.082, 0.082, 0.52, 12), tealHullMat, inkOutlineMat, 1.04);
      scope.rotation.z = Math.PI / 2;
      scope.position.set(0.72, 0.22, 0);
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), lensGlowMat);
      lens.position.set(0.98, 0.22, 0);
      weaponGroup.add(receiver, band, longBarrel, scope, lens);
      muzzleX = 2.34;
      break;
    }
    case 'gau19_rotary': {
      // Ril右側ハンド「③ 機関銃モード」オマージュの精密6連ミニガン！
      const breech = addInkShell(new THREE.CylinderGeometry(0.28, 0.3, 0.56, 18), gunmetalMat, inkOutlineMat, 1.038);
      breech.rotation.z = Math.PI / 2;
      breech.position.set(0.46, 0, 0);
      const orangeBand = new THREE.Mesh(new THREE.TorusGeometry(0.295, 0.042, 8, 18), orangeRingMat);
      orangeBand.rotation.y = Math.PI / 2;
      orangeBand.position.set(0.62, 0, 0);
      const cluster = new THREE.Group();
      cluster.position.set(1.36, 0, 0);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6;
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 1.38, 8), steelMat);
        b.rotation.z = Math.PI / 2;
        b.position.set(0, Math.sin(a) * 0.115, Math.cos(a) * 0.115);
        cluster.add(b);
      }
      for (const cx of [-0.15, 0.44]) {
        const clampRing = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.12, 16), gunmetalMat);
        clampRing.rotation.z = Math.PI / 2;
        clampRing.position.set(cx, 0, 0);
        cluster.add(clampRing);
      }
      weaponGroup.add(breech, orangeBand, cluster);
      muzzleX = 2.12;
      break;
    }
    case 'flechette_pod': {
      const housing = addInkShell(makeChunkyBox(1.04, 0.42, 0.66, 0.12), tealHullMat, inkOutlineMat, 1.035);
      housing.position.set(0.68, 0, 0);
      const trim = new THREE.Mesh(makeChunkyBox(0.16, 0.46, 0.7, 0.05), orangeRingMat);
      trim.position.set(1.06, 0, 0);
      weaponGroup.add(housing, trim);
      const offsets: [number, number][] = [
        [0.08, 0],
        [0.08, -0.19],
        [0.08, 0.19],
        [-0.08, -0.1],
        [-0.08, 0.1],
      ];
      for (const [oy, oz] of offsets) {
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.68, 12), steelMat);
        tube.rotation.z = Math.PI / 2;
        tube.position.set(1.22, oy, oz);
        weaponGroup.add(tube);
      }
      muzzleX = 1.62;
      break;
    }
    case 'airburst_30': {
      // Ril右側ハンド「② 音響弾モード」オマージュのオレンジ・カプセル弾ランチャー！
      const body = addInkShell(new THREE.CylinderGeometry(0.24, 0.26, 0.86, 16), gunmetalMat, inkOutlineMat, 1.038);
      body.rotation.z = Math.PI / 2;
      body.position.set(0.56, 0, 0);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.042, 8, 18), orangeRingMat);
      collar.rotation.y = Math.PI / 2;
      collar.position.set(0.84, 0, 0);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.92, 16), steelMat);
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(1.28, 0, 0);
      // 銃口から覗く象徴的なオレンジ・カプセル弾！
      const capsule = addInkShell(new THREE.CapsuleGeometry(0.11, 0.34, 8, 12), orangeRingMat, inkOutlineMat, 1.05);
      capsule.rotation.z = Math.PI / 2;
      capsule.position.set(1.78, 0, 0);
      const capTip = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), creamShellMat);
      capTip.position.set(1.96, 0, 0);
      weaponGroup.add(body, collar, barrel, capsule, capTip);
      muzzleX = 2.08;
      break;
    }
    case 'fpv_bomblet': {
      for (const side of [-1, 1]) {
        const rack = addInkShell(makeChunkyBox(0.88, 0.22, 0.34, 0.07), gunmetalMat, inkOutlineMat, 1.04);
        rack.position.set(0.52, 0.06, side * 0.78);
        const capsule = addInkShell(new THREE.CapsuleGeometry(0.14, 0.54, 8, 12), orangeRingMat, inkOutlineMat, 1.045);
        capsule.rotation.z = Math.PI / 2;
        capsule.position.set(0.82, -0.06, side * 0.78);
        const nose = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), creamShellMat);
        nose.position.set(1.16, -0.06, side * 0.78);
        weaponGroup.add(rack, capsule, nose);
      }
      muzzleX = 1.34;
      break;
    }
    case 'apkws_rocket': {
      for (const side of [-1, 1]) {
        const pod = addInkShell(new THREE.CylinderGeometry(0.25, 0.25, 1.12, 16), tealHullMat, inkOutlineMat, 1.038);
        pod.rotation.z = Math.PI / 2;
        pod.position.set(0.62, 0.08, side * 0.82);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.036, 8, 16), orangeRingMat);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(1.06, 0.08, side * 0.82);
        const face = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.08, 14), creamShellMat);
        face.rotation.z = Math.PI / 2;
        face.position.set(1.2, 0.08, side * 0.82);
        weaponGroup.add(pod, ring, face);
      }
      muzzleX = 1.34;
      break;
    }
    case 'coilgun_35': {
      const breech = addInkShell(makeChunkyBox(0.96, 0.38, 0.52, 0.1), gunmetalMat, inkOutlineMat, 1.038);
      breech.position.set(0.45, 0, 0);
      for (const side of [-1, 1]) {
        const rail = addInkShell(makeChunkyBox(1.92, 0.14, 0.12, 0.04), steelMat, inkOutlineMat, 1.04);
        rail.position.set(1.34, 0, side * 0.17);
        weaponGroup.add(rail);
      }
      for (let c = 0; c < 4; c++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.045, 8, 18), c % 2 === 0 ? orangeRingMat : brassMat);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(0.84 + c * 0.4, 0, 0);
        weaponGroup.add(ring);
      }
      muzzleX = 2.42;
      break;
    }
    case 'mam_l_glide': {
      for (const side of [-1, 1]) {
        const pylon = new THREE.Mesh(makeChunkyBox(0.8, 0.14, 0.24, 0.04), gunmetalMat);
        pylon.position.set(0.5, 0.08, side * 0.8);
        const munition = addInkShell(new THREE.CapsuleGeometry(0.12, 0.9, 8, 14), creamShellMat, inkOutlineMat, 1.04);
        munition.rotation.z = Math.PI / 2;
        munition.position.set(0.82, -0.04, side * 0.8);
        const seeker = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), orangeRingMat);
        seeker.position.set(1.36, -0.04, side * 0.8);
        weaponGroup.add(pylon, munition, seeker);
      }
      muzzleX = 1.52;
      break;
    }
    case 'lancet_loiter': {
      const rail = new THREE.Mesh(makeChunkyBox(1.34, 0.15, 0.28, 0.05), gunmetalMat);
      rail.position.set(0.54, 0.16, 0);
      const subBody = addInkShell(new THREE.CapsuleGeometry(0.1, 0.84, 8, 12), creamShellMat, inkOutlineMat, 1.045);
      subBody.rotation.z = Math.PI / 2;
      subBody.position.set(0.76, 0.34, 0);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), orangeRingMat);
      nose.position.set(1.22, 0.34, 0);
      const xWing1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.58, 0.045), tealHullMat);
      xWing1.rotation.x = Math.PI / 4;
      xWing1.position.set(0.82, 0.34, 0);
      const xWing2 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.58, 0.045), tealHullMat);
      xWing2.rotation.x = -Math.PI / 4;
      xWing2.position.set(0.82, 0.34, 0);
      weaponGroup.add(rail, subBody, nose, xWing1, xWing2);
      muzzleX = 1.38;
      break;
    }
    case 'ba7_tandem': {
      for (const side of [-1, 1]) {
        const tube = addInkShell(new THREE.CylinderGeometry(0.16, 0.16, 1.46, 14), tealHullMat, inkOutlineMat, 1.04);
        tube.rotation.z = Math.PI / 2;
        tube.position.set(0.72, 0.12, side * 0.8);
        const warhead = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), orangeRingMat);
        warhead.position.set(1.5, 0.12, side * 0.8);
        weaponGroup.add(tube, warhead);
      }
      muzzleX = 1.72;
      break;
    }
    case 'brimstone_salvo': {
      for (const side of [-1, 1]) {
        const rack = addInkShell(makeChunkyBox(1.06, 0.24, 0.54, 0.07), tealHullMat, inkOutlineMat, 1.04);
        rack.position.set(0.56, 0.12, side * 0.82);
        weaponGroup.add(rack);
        for (const dz of [-0.14, 0.14]) {
          const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.98, 8, 12), creamShellMat);
          m.rotation.z = Math.PI / 2;
          m.position.set(0.84, 0.08, side * 0.82 + dz);
          const dome = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), orangeRingMat);
          dome.position.set(1.4, 0.08, side * 0.82 + dz);
          weaponGroup.add(m, dome);
        }
      }
      muzzleX = 1.56;
      break;
    }
    case 'spike_nlos': {
      const box = addInkShell(makeChunkyBox(1.3, 0.42, 0.54, 0.1), tealHullMat, inkOutlineMat, 1.038);
      box.position.set(0.62, 0.14, 0);
      const collar = new THREE.Mesh(makeChunkyBox(0.18, 0.46, 0.58, 0.05), orangeRingMat);
      collar.position.set(1.12, 0.14, 0);
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), lensGlowMat);
      lens.position.set(1.3, 0.14, 0);
      weaponGroup.add(box, collar, lens);
      muzzleX = 1.48;
      break;
    }
    case 'pulse_laser': {
      const emitterBody = addInkShell(makeChunkyBox(1.18, 0.34, 0.38, 0.09), creamShellMat, inkOutlineMat, 1.038);
      emitterBody.position.set(0.62, 0, 0);
      const lensBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 1.2, 16), steelMat);
      lensBarrel.rotation.z = Math.PI / 2;
      lensBarrel.position.set(1.24, 0, 0);
      const focusLens = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 12), lensGlowMat);
      focusLens.position.set(1.9, 0, 0);
      const coilBand = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.042, 8, 16), orangeRingMat);
      coilBand.rotation.y = Math.PI / 2;
      coilBand.position.set(1.46, 0, 0);
      weaponGroup.add(emitterBody, lensBarrel, focusLens, coilBand);
      muzzleX = 2.08;
      break;
    }
    case 'ew_hpm_emitter': {
      // Ril右側ハンド「① 電撃モード」オマージュの3本爪エレクトリック・ショック発生器！
      const gen = addInkShell(new THREE.CylinderGeometry(0.24, 0.26, 0.72, 16), gunmetalMat, inkOutlineMat, 1.038);
      gen.rotation.z = Math.PI / 2;
      gen.position.set(0.46, 0.04, 0);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.042, 8, 18), orangeRingMat);
      band.rotation.y = Math.PI / 2;
      band.position.set(0.7, 0.04, 0);
      weaponGroup.add(gen, band);
      addRilMultiToolClaw(weaponGroup, 0.88, 0.04, 0, gunmetalMat, steelMat, orangeRingMat, inkOutlineMat, 1.25);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), lensGlowMat);
      core.position.set(1.26, 0.04, 0);
      weaponGroup.add(core);
      muzzleX = 1.56;
      break;
    }
    case 'micro_missile':
    default: {
      for (const side of [-1, 1]) {
        const pod = addInkShell(makeChunkyBox(1.0, 0.36, 0.42, 0.09), tealHullMat, inkOutlineMat, 1.04);
        pod.position.set(0.44, 0.14, side * 0.8);
        weaponGroup.add(pod);
        for (const tz of [-0.1, 0.1]) {
          const warhead = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), orangeRingMat);
          warhead.position.set(0.98, 0.14, side * 0.8 + tz);
          weaponGroup.add(warhead);
        }
      }
      muzzleX = 1.22;
      break;
    }
  }

  // 発砲マズルフラッシュ（射撃瞬間のみ温かく発光）
  const muzzleGeo = new THREE.OctahedronGeometry(0.42, 1);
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
  (rig.shadowDisc.material as THREE.MeshBasicMaterial).opacity = 0.38 * altFade;

  const boostVal = v.boostIntensity ?? 0;
  const rotorSpeed = 16 + v.thrustIntensity * 18 + boostVal * 16;
  for (const r of rig.rotorMeshes) {
    const sign = r.userData?.reverseSpin ? -1 : 1;
    r.rotation.y = v.elapsed * rotorSpeed * sign;
  }

  // 愛嬌のある元気な可動アニメーション
  const moveRate = 5.5 + v.thrustIntensity * 7.5 + boostVal * 6.0;
  const flightSweep = v.thrustIntensity * 0.36 + boostVal * 0.28;
  for (const limb of rig.animatedLimbs) {
    const o = limb.obj;
    switch (limb.kind) {
      case 'legL':
        o.rotation.z = limb.baseRotZ - 0.12 - flightSweep + Math.sin(v.elapsed * 4.2) * 0.1;
        break;
      case 'legR':
        o.rotation.z = limb.baseRotZ - 0.16 - flightSweep - Math.sin(v.elapsed * 4.2) * 0.1;
        break;
      case 'armL':
        o.rotation.z = limb.baseRotZ + Math.sin(v.elapsed * 3.4) * 0.07;
        break;
      case 'armR':
        o.rotation.z = limb.baseRotZ + v.recoilAnim * 0.14;
        break;
      case 'quadLeg': {
        const strideAmp = 0.18 + v.thrustIntensity * 0.34 + boostVal * 0.2;
        o.rotation.z = limb.baseRotZ + Math.sin(v.elapsed * moveRate + limb.phase) * strideAmp;
        break;
      }
      case 'insectLeg': {
        const waveAmp = 0.1 + v.thrustIntensity * 0.14;
        o.rotation.z = limb.baseRotZ + Math.sin(v.elapsed * (moveRate * 1.35) + limb.phase) * waveAmp;
        break;
      }
      case 'spiderLeg': {
        const gaitAmp = 0.11 + v.thrustIntensity * 0.18;
        o.rotation.x = limb.baseRotX + Math.sin(v.elapsed * moveRate + limb.phase) * gaitAmp;
        break;
      }
      case 'heavyLeg': {
        const stompAmp = 0.08 + v.thrustIntensity * 0.12;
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
        o.rotation.y = limb.baseRotY + Math.sin(v.elapsed * 5.2) * (0.24 + v.thrustIntensity * 0.2);
        o.rotation.z = limb.baseRotZ + Math.cos(v.elapsed * 3.6) * 0.08;
        break;
      case 'antenna':
        o.rotation.z = limb.baseRotZ + Math.sin(v.elapsed * 7.8 + limb.phase) * 0.12;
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

  rig.weaponGroup.position.x = rig.baseWeaponX - v.recoilAnim * 0.3;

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
    mat.opacity = 0.34 + Math.min(0.62, (v.thrustIntensity + boostVal) * 0.62 * boost);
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
    mat.opacity = v.rcsLeftPulse * 0.78;
    rcs.scale.setScalar(0.5 + v.rcsLeftPulse * 0.8);
  }
  for (const rcs of rig.rcsRightPlumes) {
    const mat = rcs.material as THREE.MeshBasicMaterial;
    mat.opacity = v.rcsRightPulse * 0.78;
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
      bMat.emissive.setHex(0xf2ead6);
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
