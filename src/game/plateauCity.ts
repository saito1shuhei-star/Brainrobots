import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { TilesRenderer } from '3d-tiles-renderer/three';
import { GLTFExtensionsPlugin } from '3d-tiles-renderer/three/plugins';
import { disposeObject3D } from './droneMesh3d';

// 国土交通省 PLATEAU 公開 3D Tiles（東京都千代田区 2025年最新 LOD2 テクスチャなし）
// 事前検証済み: HTTP 200 / Access-Control-Allow-Origin: * / Draco圧縮GLB
export const PLATEAU_CHIYODA_URL =
  'https://api.plateauview.mlit.go.jp/datacatalog/3dtiles/13101-bldg-lod2-notexture-latest/tileset.json';

// 東京駅・丸の内駅前広場（広場の周囲を実在の高層ビル群が360°囲む好立地）
export const PLATEAU_ORIGIN_MARUNOUCHI = {
  label: '東京都千代田区 丸の内',
  latDeg: 35.68124,
  lonDeg: 139.76525,
  heightM: 39.5,
} as const;

export type PlateauLoadStatus = 'idle' | 'loading' | 'live' | 'fallback';

// WGS84 楕円体定数
const WGS84_A = 6378137.0;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = 2 * WGS84_F - WGS84_F * WGS84_F;

/**
 * 測地座標 (緯度[deg], 経度[deg], 楕円体高[m]) → WGS84 地球中心直交座標 (ECEF [m])
 */
export function geodeticToEcef(
  latDeg: number,
  lonDeg: number,
  heightM: number,
): THREE.Vector3 {
  const lat = THREE.MathUtils.degToRad(latDeg);
  const lon = THREE.MathUtils.degToRad(lonDeg);
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinLon = Math.sin(lon);
  const cosLon = Math.cos(lon);
  const n = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);

  const x = (n + heightM) * cosLat * cosLon;
  const y = (n + heightM) * cosLat * sinLon;
  const z = (n * (1 - WGS84_E2) + heightM) * sinLat;
  return new THREE.Vector3(x, y, z);
}

/**
 * ECEF 座標系 → ローカル ENU（Three.js 右手 Y-up: +X=東, +Y=上, +Z=南）への変換行列
 * 原点 (latDeg, lonDeg, heightM) がローカル (0, yOffset, 0) に一致する。
 */
export function createEcefToLocalEnuMatrix(
  latDeg: number,
  lonDeg: number,
  heightM: number,
  scale = 1.0,
  yOffset = 0,
): THREE.Matrix4 {
  const lat = THREE.MathUtils.degToRad(latDeg);
  const lon = THREE.MathUtils.degToRad(lonDeg);
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinLon = Math.sin(lon);
  const cosLon = Math.cos(lon);

  const originEcef = geodeticToEcef(latDeg, lonDeg, heightM);

  // ローカル基底（ECEF表現）: East (+X), Up (+Y), South (+Z = -North)
  const ex = -sinLon;
  const ey = cosLon;
  const ez = 0;

  const ux = cosLat * cosLon;
  const uy = cosLat * sinLon;
  const uz = sinLat;

  const sx = sinLat * cosLon;
  const sy = sinLat * sinLon;
  const sz = -cosLat;

  // R = [e^T; u^T; s^T], t = -R * originEcef
  const tx = -(ex * originEcef.x + ey * originEcef.y + ez * originEcef.z);
  const ty = -(ux * originEcef.x + uy * originEcef.y + uz * originEcef.z);
  const tz = -(sx * originEcef.x + sy * originEcef.y + sz * originEcef.z);

  const mat = new THREE.Matrix4();
  mat.set(
    ex * scale, ey * scale, ez * scale, tx * scale,
    ux * scale, uy * scale, uz * scale, ty * scale + yOffset,
    sx * scale, sy * scale, sz * scale, tz * scale,
    0, 0, 0, 1,
  );
  return mat;
}

/**
 * ミリタリージオラマ／日照コンクリート調の建築マテリアル（艶消し石材・暖色ハイライト）
 * 単一シェーダー共有によりモバイルでも低ドローコール・60fps維持
 */
function createTacticalBuildingMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x8d887c,
    roughness: 0.88,
    metalness: 0.06,
    emissive: 0x1b1915,
    emissiveIntensity: 0.14,
    flatShading: false,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTacWorldPos;
        varying vec3 vTacWorldNormal;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 tacWp = modelMatrix * vec4(transformed, 1.0);
        vTacWorldPos = tacWp.xyz;
        vTacWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTacWorldPos;
        varying vec3 vTacWorldNormal;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `
        // 自然光コンクリート階調（低層ダークコンクリート → 高層日照ウォームストーン）＋控えめな階層陰影
        float hNorm = clamp(vTacWorldPos.y / 65.0, 0.0, 1.0);
        vec3 baseTint = mix(vec3(0.26, 0.25, 0.22), vec3(0.76, 0.72, 0.63), hNorm);
        float roofMask = smoothstep(0.62, 0.92, vTacWorldNormal.y);
        float floorGroove = smoothstep(0.90, 0.99, abs(sin(vTacWorldPos.y * 0.95)));
        vec3 warmSunTint = vec3(0.86, 0.80, 0.68);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, baseTint, 0.42);
        gl_FragColor.rgb -= vec3(0.06, 0.06, 0.05) * floorGroove;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, warmSunTint, roofMask * 0.18);
        #include <dithering_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => 'brainrobots_plateau_military_v11';
  return mat;
}

/**
 * 読み込み中／オフライン／CORS不可時用のプロシージャル丸の内スカイライン（日照コンクリート調）
 */
function buildProceduralUrbanFallback(
  buildingMat: THREE.MeshStandardMaterial,
  clearCenterHalfSize: number,
): THREE.Group {
  const group = new THREE.Group();
  const edgeMat = new THREE.LineBasicMaterial({
    color: 0x9c927d,
    transparent: true,
    opacity: 0.28,
  });

  // 丸の内駅前広場を囲む実寸感のビル群（リング状に配置し中央戦闘エリアを確保）
  const blocks: [number, number, number, number, number][] = [];
  for (let gx = -4; gx <= 4; gx++) {
    for (let gz = -4; gz <= 4; gz++) {
      const cx = gx * 48;
      const cz = gz * 48;
      if (Math.abs(cx) < clearCenterHalfSize && Math.abs(cz) < clearCenterHalfSize) {
        continue;
      }
      const hash = Math.abs(Math.sin(gx * 12.9898 + gz * 78.233) * 43758.5453) % 1;
      const w = 18 + hash * 16;
      const d = 18 + ((hash * 7.3) % 1) * 16;
      const distRing = Math.hypot(cx, cz);
      const h = distRing < 135 ? 24 + hash * 52 : 16 + hash * 42;
      blocks.push([cx + (hash - 0.5) * 8, cz + (((hash * 3.1) % 1) - 0.5) * 8, w, h, d]);
    }
  }

  for (const [bx, bz, bw, bh, bd] of blocks) {
    const geo = new THREE.BoxGeometry(bw, bh, bd);
    const mesh = new THREE.Mesh(geo, buildingMat);
    mesh.position.set(bx, bh * 0.5, bz);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    group.add(mesh);

    // 屋上輪郭のみシアン発光ライン
    const topGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(bw + 0.1, 0.35, bd + 0.1));
    const topLine = new THREE.LineSegments(topGeo, edgeMat);
    topLine.position.set(bx, bh + 0.15, bz);
    group.add(topLine);
  }

  return group;
}

export interface PlateauCityOptions {
  tilesetUrl?: string;
  latDeg?: number;
  lonDeg?: number;
  heightM?: number;
  scale?: number;
  clearCenterHalfSize?: number;
  errorTarget?: number;
}

/**
 * 国土交通省 PLATEAU 3D Tiles 都市モデル＋自動フォールバック管理レイヤー
 */
export class PlateauCityLayer {
  public readonly root = new THREE.Group();
  public readonly tilesAnchor = new THREE.Group();
  public readonly fallbackGroup: THREE.Group;

  private tilesRenderer: TilesRenderer | null = null;
  private dracoLoader: DRACOLoader | null = null;
  private buildingMat: THREE.MeshStandardMaterial;
  private options: Required<PlateauCityOptions>;

  private status: PlateauLoadStatus = 'idle';
  private started = false;
  private loadedModelCount = 0;
  private errorCount = 0;
  private loadElapsed = 0;
  private lastCamera: THREE.PerspectiveCamera | null = null;

  constructor(opts: PlateauCityOptions = {}) {
    this.options = {
      tilesetUrl: opts.tilesetUrl ?? PLATEAU_CHIYODA_URL,
      latDeg: opts.latDeg ?? PLATEAU_ORIGIN_MARUNOUCHI.latDeg,
      lonDeg: opts.lonDeg ?? PLATEAU_ORIGIN_MARUNOUCHI.lonDeg,
      heightM: opts.heightM ?? PLATEAU_ORIGIN_MARUNOUCHI.heightM,
      scale: opts.scale ?? 0.62,
      clearCenterHalfSize: opts.clearCenterHalfSize ?? 78,
      errorTarget: opts.errorTarget ?? 18,
    };

    this.buildingMat = createTacticalBuildingMaterial();
    this.fallbackGroup = buildProceduralUrbanFallback(
      this.buildingMat,
      this.options.clearCenterHalfSize,
    );

    // ECEF → ローカル ENU 変換行列を tilesAnchor に適用
    const enuMatrix = createEcefToLocalEnuMatrix(
      this.options.latDeg,
      this.options.lonDeg,
      this.options.heightM,
      this.options.scale,
      0,
    );
    this.tilesAnchor.matrixAutoUpdate = false;
    this.tilesAnchor.matrix.copy(enuMatrix);
    this.tilesAnchor.matrixWorldNeedsUpdate = true;

    this.root.add(this.tilesAnchor, this.fallbackGroup);
  }

  public getStatus(): PlateauLoadStatus {
    return this.status;
  }

  public getStatusLabel(): string {
    switch (this.status) {
      case 'live':
        return `PLATEAU LIVE (${this.loadedModelCount} tiles)`;
      case 'loading':
        return 'PLATEAU 都市読込中...';
      case 'fallback':
        return '都市フォールバック';
      default:
        return 'PLATEAU 待機';
    }
  }

  public getLoadedModelCount(): number {
    return this.loadedModelCount;
  }

  private ensureInitialized(): void {
    if (this.started) return;
    this.started = true;

    if (typeof window === 'undefined' || typeof fetch === 'undefined') {
      this.status = 'fallback';
      return;
    }

    try {
      this.status = 'loading';
      const tiles = new TilesRenderer(this.options.tilesetUrl);
      tiles.fetchOptions = { mode: 'cors' };
      tiles.errorTarget = this.options.errorTarget;
      tiles.maxDepth = 8;
      tiles.loadSiblings = false;
      tiles.lruCache.minSize = 24;
      tiles.lruCache.maxSize = 56;
      tiles.downloadQueue.maxJobsPerOrigin = 4;
      tiles.parseQueue.maxJobs = 2;

      const metaEnv = (import.meta as { env?: { BASE_URL?: string } }).env;
      const baseUrl = metaEnv?.BASE_URL ?? '/';
      const draco = new DRACOLoader();
      draco.setDecoderPath(`${baseUrl}draco/`);
      draco.setDecoderConfig({ type: 'wasm' });
      this.dracoLoader = draco;

      tiles.registerPlugin(
        new GLTFExtensionsPlugin({
          rtc: true,
          dracoLoader: draco,
          autoDispose: false,
        }),
      );

      tiles.addEventListener('load-model', ({ scene }) => {
        scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else if (mesh.material) {
            mesh.material.dispose();
          }
          mesh.material = this.buildingMat;
          mesh.castShadow = false;
          mesh.receiveShadow = true;
        });

        this.loadedModelCount += 1;
        this.status = 'live';
        // 実在 PLATEAU 建物が読み込めたらフォールバックビル群を自動で切り替え非表示に
        this.fallbackGroup.visible = false;
      });

      tiles.addEventListener('dispose-model', () => {
        this.loadedModelCount = Math.max(0, this.loadedModelCount - 1);
      });

      tiles.addEventListener('load-error', () => {
        this.errorCount += 1;
        if (this.loadedModelCount === 0 && this.errorCount >= 3) {
          this.status = 'fallback';
          this.fallbackGroup.visible = true;
        }
      });

      this.tilesAnchor.add(tiles.group);
      this.tilesRenderer = tiles;
    } catch {
      this.status = 'fallback';
      this.fallbackGroup.visible = true;
    }
  }

  public update(
    camera: THREE.PerspectiveCamera,
    renderer: THREE.WebGLRenderer | null,
    dt: number,
  ): void {
    this.ensureInitialized();
    if (!this.tilesRenderer || !renderer) return;

    this.loadElapsed += dt;
    if (this.status === 'loading' && this.loadedModelCount === 0 && this.loadElapsed > 10) {
      this.status = 'fallback';
      this.fallbackGroup.visible = true;
    }

    if (this.lastCamera !== camera) {
      if (this.lastCamera) {
        this.tilesRenderer.deleteCamera(this.lastCamera);
      }
      this.tilesRenderer.setCamera(camera);
      this.lastCamera = camera;
    }
    this.tilesRenderer.setResolutionFromRenderer(camera, renderer);
    this.root.updateMatrixWorld(true);
    this.tilesRenderer.update();
  }

  public dispose(): void {
    if (this.tilesRenderer) {
      this.tilesRenderer.dispose();
      this.tilesRenderer = null;
    }
    if (this.dracoLoader) {
      this.dracoLoader.dispose();
      this.dracoLoader = null;
    }
    disposeObject3D(this.fallbackGroup);
    this.buildingMat.dispose();
  }
}
