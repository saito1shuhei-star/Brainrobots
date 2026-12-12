import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture | null;
  bumpMap: THREE.CanvasTexture | null;
  roughnessMap: THREE.CanvasTexture | null;
}

export interface SharedTextures {
  hangarFloor: PbrTextureSet;
  armorMetal: PbrTextureSet;
  carbonWeave: PbrTextureSet;
  coverConcrete: PbrTextureSet;
  debrisRock: PbrTextureSet;
  solarPanel: PbrTextureSet;
  earthSurface: THREE.CanvasTexture | null;
}

let cachedTextures: SharedTextures | null = null;

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return [canvas, ctx];
}

function toTexture(
  canvas: HTMLCanvasElement,
  options: {
    srgb?: boolean;
    repeatX?: number;
    repeatY?: number;
    anisotropy?: number;
  } = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (options.repeatX || options.repeatY) {
    tex.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  }
  tex.anisotropy = options.anisotropy ?? 8;
  if (options.srgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildHangarFloorSet(): PbrTextureSet {
  const size = 1024;
  const col = createCanvas(size, size);
  const bump = createCanvas(size, size);
  const rough = createCanvas(size, size);
  if (!col || !bump || !rough) return { map: null, bumpMap: null, roughnessMap: null };

  const [cCanvas, c] = col;
  const [bCanvas, b] = bump;
  const [rCanvas, r] = rough;
  const rand = seededRand(4021);

  // 工業用重鋼板ベース
  c.fillStyle = '#18212c';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);
  r.fillStyle = '#9c9c9c';
  r.fillRect(0, 0, size, size);

  // パネルごとの微細な明度・粗さ差
  const tiles = 4;
  const step = size / tiles;
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const shade = 20 + Math.floor(rand() * 14);
      c.fillStyle = `rgb(${shade}, ${shade + 8}, ${shade + 17})`;
      c.fillRect(tx * step + 4, ty * step + 4, step - 8, step - 8);

      const roughVal = 115 + Math.floor(rand() * 55);
      r.fillStyle = `rgb(${roughVal}, ${roughVal}, ${roughVal})`;
      r.fillRect(tx * step + 4, ty * step + 4, step - 8, step - 8);
    }
  }

  // 微細なブラッシュド・摩耗グレイン
  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 10 + rand() * 52;
    const bright = rand() > 0.5;
    c.fillStyle = bright ? 'rgba(200, 224, 248, 0.032)' : 'rgba(4, 8, 12, 0.055)';
    c.fillRect(x, y, w, 1.5);
    b.fillStyle = bright ? 'rgba(210, 210, 210, 0.08)' : 'rgba(50, 50, 50, 0.08)';
    b.fillRect(x, y, w, 1.5);
    r.fillStyle = bright ? 'rgba(80, 80, 80, 0.06)' : 'rgba(210, 210, 210, 0.06)';
    r.fillRect(x, y, w, 2);
  }

  // オイル汚れ・タイヤ跡風スポット
  for (let i = 0; i < 48; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const rad = 18 + rand() * 68;
    const g = c.createRadialGradient(gx, gy, 2, gx, gy, rad);
    g.addColorStop(0, 'rgba(5, 9, 14, 0.22)');
    g.addColorStop(1, 'rgba(5, 9, 14, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(gx, gy, rad, 0, Math.PI * 2);
    c.fill();

    const rg = r.createRadialGradient(gx, gy, 2, gx, gy, rad);
    rg.addColorStop(0, 'rgba(55, 55, 55, 0.35)');
    rg.addColorStop(1, 'rgba(55, 55, 55, 0)');
    r.fillStyle = rg;
    r.beginPath();
    r.arc(gx, gy, rad, 0, Math.PI * 2);
    r.fill();
  }

  // 深いパネル目地とボルトリベット
  c.strokeStyle = '#090e15';
  c.lineWidth = 5;
  b.strokeStyle = '#202020';
  b.lineWidth = 6;
  r.strokeStyle = '#e5e5e5';
  r.lineWidth = 6;
  for (let i = 0; i <= tiles; i++) {
    const pos = i * step;
    for (const ctx of [c, b, r]) {
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, size);
      ctx.moveTo(0, pos);
      ctx.lineTo(size, pos);
      ctx.stroke();
    }
  }

  // エッジハイライト＆リベット
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const x0 = tx * step;
      const y0 = ty * step;
      c.strokeStyle = 'rgba(148, 184, 218, 0.14)';
      c.lineWidth = 2;
      c.strokeRect(x0 + 5, y0 + 5, step - 10, step - 10);

      for (const rx of [16, step - 16]) {
        for (const ry of [16, step - 16]) {
          c.fillStyle = '#334457';
          c.beginPath();
          c.arc(x0 + rx, y0 + ry, 3.2, 0, Math.PI * 2);
          c.fill();
          b.fillStyle = '#d4d4d4';
          b.beginPath();
          b.arc(x0 + rx, y0 + ry, 3.4, 0, Math.PI * 2);
          b.fill();
        }
      }
    }
  }

  // 戦術誘導ペイントライン（リアルなかすれ感付き）
  c.strokeStyle = 'rgba(245, 158, 11, 0.28)';
  c.lineWidth = 8;
  c.setLineDash([36, 20]);
  c.beginPath();
  c.moveTo(0, size * 0.5);
  c.lineTo(size, size * 0.5);
  c.stroke();
  c.setLineDash([]);

  c.strokeStyle = 'rgba(56, 189, 248, 0.22)';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(size * 0.5, 0);
  c.lineTo(size * 0.5, size);
  c.stroke();

  return {
    map: toTexture(cCanvas, { srgb: true, repeatX: 12, repeatY: 12, anisotropy: 8 }),
    bumpMap: toTexture(bCanvas, { repeatX: 12, repeatY: 12, anisotropy: 8 }),
    roughnessMap: toTexture(rCanvas, { repeatX: 12, repeatY: 12, anisotropy: 8 }),
  };
}

function buildArmorMetalSet(): PbrTextureSet {
  const size = 512;
  const col = createCanvas(size, size);
  const bump = createCanvas(size, size);
  const rough = createCanvas(size, size);
  if (!col || !bump || !rough) return { map: null, bumpMap: null, roughnessMap: null };

  const [cCanvas, c] = col;
  const [bCanvas, b] = bump;
  const [rCanvas, r] = rough;
  const rand = seededRand(8813);

  c.fillStyle = '#d8e1ea';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);
  r.fillStyle = '#747474';
  r.fillRect(0, 0, size, size);

  // ヘアライン加工
  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 24 + rand() * 90;
    const hi = rand() > 0.5;
    c.fillStyle = hi ? 'rgba(255,255,255,0.06)' : 'rgba(25,35,48,0.06)';
    c.fillRect(x, y, len, 1);
    b.fillStyle = hi ? 'rgba(220,220,220,0.09)' : 'rgba(40,40,40,0.09)';
    b.fillRect(x, y, len, 1);
    r.fillStyle = hi ? 'rgba(60,60,60,0.08)' : 'rgba(170,170,170,0.08)';
    r.fillRect(x, y, len, 1.5);
  }

  // 装甲パネル分割線＆点検ハッチ
  const lines = [128, 256, 384];
  c.strokeStyle = 'rgba(20, 30, 42, 0.55)';
  c.lineWidth = 2.5;
  b.strokeStyle = '#242424';
  b.lineWidth = 3;
  for (const p of lines) {
    for (const ctx of [c, b]) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
  }
  // ボルト穴
  for (let y = 20; y < size; y += 128) {
    for (let x = 20; x < size; x += 128) {
      for (const ox of [0, 88]) {
        for (const oy of [0, 88]) {
          c.fillStyle = 'rgba(18, 26, 36, 0.6)';
          c.beginPath();
          c.arc(x + ox, y + oy, 2.5, 0, Math.PI * 2);
          c.fill();
          b.fillStyle = '#383838';
          b.beginPath();
          b.arc(x + ox, y + oy, 2.8, 0, Math.PI * 2);
          b.fill();
        }
      }
    }
  }

  return {
    map: toTexture(cCanvas, { srgb: true, repeatX: 1, repeatY: 1, anisotropy: 4 }),
    bumpMap: toTexture(bCanvas, { repeatX: 1, repeatY: 1, anisotropy: 4 }),
    roughnessMap: toTexture(rCanvas, { repeatX: 1, repeatY: 1, anisotropy: 4 }),
  };
}

function buildCarbonWeaveSet(): PbrTextureSet {
  const size = 256;
  const col = createCanvas(size, size);
  const bump = createCanvas(size, size);
  const rough = createCanvas(size, size);
  if (!col || !bump || !rough) return { map: null, bumpMap: null, roughnessMap: null };

  const [cCanvas, c] = col;
  const [bCanvas, b] = bump;
  const [rCanvas, r] = rough;

  c.fillStyle = '#1b222c';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#505050';
  b.fillRect(0, 0, size, size);
  r.fillStyle = '#787878';
  r.fillRect(0, 0, size, size);

  const cell = 16;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const diag = ((x / cell + y / cell) & 1) === 0;
      const g = diag
        ? c.createLinearGradient(x, y, x + cell, y)
        : c.createLinearGradient(x, y, x, y + cell);
      g.addColorStop(0, '#141a22');
      g.addColorStop(0.5, '#3b4758');
      g.addColorStop(1, '#141a22');
      c.fillStyle = g;
      c.fillRect(x + 1, y + 1, cell - 2, cell - 2);

      b.fillStyle = diag ? '#c8c8c8' : '#969696';
      b.fillRect(x + 2, y + 2, cell - 4, cell - 4);
      r.fillStyle = diag ? '#4a4a4a' : '#8a8a8a';
      r.fillRect(x + 1, y + 1, cell - 2, cell - 2);
    }
  }

  return {
    map: toTexture(cCanvas, { srgb: true, repeatX: 3, repeatY: 3, anisotropy: 4 }),
    bumpMap: toTexture(bCanvas, { repeatX: 3, repeatY: 3, anisotropy: 4 }),
    roughnessMap: toTexture(rCanvas, { repeatX: 3, repeatY: 3, anisotropy: 4 }),
  };
}

function buildCoverConcreteSet(): PbrTextureSet {
  const size = 512;
  const col = createCanvas(size, size);
  const bump = createCanvas(size, size);
  const rough = createCanvas(size, size);
  if (!col || !bump || !rough) return { map: null, bumpMap: null, roughnessMap: null };

  const [cCanvas, c] = col;
  const [bCanvas, b] = bump;
  const [rCanvas, r] = rough;
  const rand = seededRand(5150);

  c.fillStyle = '#2d3948';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);
  r.fillStyle = '#c8c8c8';
  r.fillRect(0, 0, size, size);

  // コンクリート＆重鋼板質感ノイズ
  for (let i = 0; i < 6000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const sz = 1 + rand() * 3.5;
    const hi = rand() > 0.5;
    c.fillStyle = hi ? 'rgba(210, 224, 240, 0.06)' : 'rgba(8, 12, 18, 0.09)';
    c.fillRect(x, y, sz, sz);
    b.fillStyle = hi ? 'rgba(220,220,220,0.12)' : 'rgba(35,35,35,0.12)';
    b.fillRect(x, y, sz, sz);
  }

  // 構造リブと凹み
  c.strokeStyle = '#151e29';
  c.lineWidth = 6;
  c.strokeRect(12, 12, size - 24, size - 24);
  b.strokeStyle = '#252525';
  b.lineWidth = 8;
  b.strokeRect(12, 12, size - 24, size - 24);

  // 下部ハザード警戒ストライプ
  const stripeY = size - 88;
  c.save();
  c.beginPath();
  c.rect(0, stripeY, size, 48);
  c.clip();
  c.fillStyle = '#141920';
  c.fillRect(0, stripeY, size, 48);
  c.fillStyle = '#d97706';
  for (let x = -64; x < size + 64; x += 48) {
    c.beginPath();
    c.moveTo(x, stripeY + 48);
    c.lineTo(x + 24, stripeY + 48);
    c.lineTo(x + 48, stripeY);
    c.lineTo(x + 24, stripeY);
    c.closePath();
    c.fill();
  }
  c.restore();

  return {
    map: toTexture(cCanvas, { srgb: true, repeatX: 1, repeatY: 1, anisotropy: 8 }),
    bumpMap: toTexture(bCanvas, { repeatX: 1, repeatY: 1, anisotropy: 8 }),
    roughnessMap: toTexture(rCanvas, { repeatX: 1, repeatY: 1, anisotropy: 8 }),
  };
}

function buildDebrisRockSet(): PbrTextureSet {
  const size = 512;
  const col = createCanvas(size, size);
  const bump = createCanvas(size, size);
  if (!col || !bump) return { map: null, bumpMap: null, roughnessMap: null };

  const [cCanvas, c] = col;
  const [bCanvas, b] = bump;
  const rand = seededRand(9901);

  c.fillStyle = '#475261';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);

  for (let i = 0; i < 4500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 1 + rand() * 5;
    const v = 55 + Math.floor(rand() * 75);
    c.fillStyle = `rgba(${v}, ${v + 5}, ${v + 12}, 0.25)`;
    c.fillRect(x, y, rad, rad);
    b.fillStyle = `rgba(${v * 2}, ${v * 2}, ${v * 2}, 0.25)`;
    b.fillRect(x, y, rad, rad);
  }

  // 衝突クレーターと亀裂
  for (let i = 0; i < 34; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const cr = 10 + rand() * 34;
    const g = b.createRadialGradient(cx, cy, cr * 0.2, cx, cy, cr);
    g.addColorStop(0, '#222222');
    g.addColorStop(0.75, '#555555');
    g.addColorStop(0.92, '#c8c8c8');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    b.fillStyle = g;
    b.beginPath();
    b.arc(cx, cy, cr, 0, Math.PI * 2);
    b.fill();

    c.fillStyle = 'rgba(18, 22, 28, 0.25)';
    c.beginPath();
    c.arc(cx, cy, cr * 0.72, 0, Math.PI * 2);
    c.fill();
  }

  return {
    map: toTexture(cCanvas, { srgb: true, repeatX: 1, repeatY: 1, anisotropy: 4 }),
    bumpMap: toTexture(bCanvas, { repeatX: 1, repeatY: 1, anisotropy: 4 }),
    roughnessMap: null,
  };
}

function buildSolarPanelSet(): PbrTextureSet {
  const size = 256;
  const col = createCanvas(size, size);
  const bump = createCanvas(size, size);
  if (!col || !bump) return { map: null, bumpMap: null, roughnessMap: null };

  const [cCanvas, c] = col;
  const [bCanvas, b] = bump;

  c.fillStyle = '#092447';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#707070';
  b.fillRect(0, 0, size, size);

  const cellW = 32;
  const cellH = 64;
  for (let y = 0; y < size; y += cellH) {
    for (let x = 0; x < size; x += cellW) {
      c.fillStyle = '#0d3666';
      c.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);
      c.strokeStyle = 'rgba(186, 230, 253, 0.35)';
      c.lineWidth = 1;
      for (let ly = y + 8; ly < y + cellH - 4; ly += 8) {
        c.beginPath();
        c.moveTo(x + 3, ly);
        c.lineTo(x + cellW - 3, ly);
        c.stroke();
      }
      b.strokeStyle = '#222222';
      b.lineWidth = 2;
      b.strokeRect(x + 1, y + 1, cellW - 2, cellH - 2);
    }
  }

  return {
    map: toTexture(cCanvas, { srgb: true, repeatX: 2, repeatY: 2, anisotropy: 4 }),
    bumpMap: toTexture(bCanvas, { repeatX: 2, repeatY: 2, anisotropy: 4 }),
    roughnessMap: null,
  };
}

function buildEarthTexture(): THREE.CanvasTexture | null {
  const w = 1024;
  const h = 512;
  const created = createCanvas(w, h);
  if (!created) return null;
  const [canvas, c] = created;
  const rand = seededRand(2042);

  // 深海グラデーション
  const sea = c.createLinearGradient(0, 0, 0, h);
  sea.addColorStop(0, '#dbeafe');
  sea.addColorStop(0.1, '#0b3872');
  sea.addColorStop(0.5, '#072a5e');
  sea.addColorStop(0.9, '#0a356d');
  sea.addColorStop(1, '#dbeafe');
  c.fillStyle = sea;
  c.fillRect(0, 0, w, h);

  // 大陸群（自然な多層ブロブ）
  for (let i = 0; i < 42; i++) {
    const cx = rand() * w;
    const cy = 60 + rand() * (h - 120);
    const rx = 28 + rand() * 88;
    const ry = 18 + rand() * 54;
    const g = c.createRadialGradient(cx, cy, 4, cx, cy, Math.max(rx, ry));
    g.addColorStop(0, rand() > 0.4 ? '#2b593c' : '#6c6348');
    g.addColorStop(0.65, '#1f4934');
    g.addColorStop(1, 'rgba(31, 73, 52, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(cx, cy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    c.fill();
  }

  // 夜間都市光クラスター
  c.fillStyle = 'rgba(253, 224, 71, 0.35)';
  for (let i = 0; i < 180; i++) {
    const x = rand() * w;
    const y = 90 + rand() * (h - 180);
    c.fillRect(x, y, 1.8, 1.8);
  }

  // 渦巻く白雲レイヤー
  for (let i = 0; i < 110; i++) {
    const cx = rand() * w;
    const cy = 24 + rand() * (h - 48);
    const rx = 24 + rand() * 110;
    const ry = 6 + rand() * 20;
    const g = c.createRadialGradient(cx, cy, 2, cx, cy, rx);
    g.addColorStop(0, 'rgba(241, 248, 255, 0.55)');
    g.addColorStop(0.6, 'rgba(224, 242, 254, 0.25)');
    g.addColorStop(1, 'rgba(224, 242, 254, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(cx, cy, rx, ry, (rand() - 0.5) * 0.5, 0, Math.PI * 2);
    c.fill();
  }

  return toTexture(canvas, { srgb: true, repeatX: 1, repeatY: 1, anisotropy: 4 });
}

export function getSharedTextures(): SharedTextures {
  if (!cachedTextures) {
    cachedTextures = {
      hangarFloor: buildHangarFloorSet(),
      armorMetal: buildArmorMetalSet(),
      carbonWeave: buildCarbonWeaveSet(),
      coverConcrete: buildCoverConcreteSet(),
      debrisRock: buildDebrisRockSet(),
      solarPanel: buildSolarPanelSet(),
      earthSurface: buildEarthTexture(),
    };
  }
  return cachedTextures;
}

/**
 * 外部HDR不要のプロシージャル IBL 環境マップ（PMREM）を生成
 * 金属・チタン・カーボン・ガラスにリアルな環境反射を与える
 */
export function buildProceduralEnvironmentMap(
  renderer: THREE.WebGLRenderer,
  mode: 'hangar' | 'orbital',
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(mode === 'orbital' ? 0x030814 : 0x0c141f);

  const addPanel = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    color: number,
    lookOrigin = true,
  ) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }),
    );
    mesh.position.set(x, y, z);
    if (lookOrigin) mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };

  if (mode === 'hangar') {
    // 天井の複数リニア工業LEDソフトボックス
    addPanel(0, 14, -10, 22, 3.2, 0xe0f2fe);
    addPanel(0, 14, 10, 22, 3.2, 0xf8fafc);
    addPanel(-14, 10, 0, 14, 3.5, 0x38bdf8);
    addPanel(14, 10, 0, 14, 3.5, 0xfef3c7);
    // 暖色の工業バウンス光
    addPanel(0, -10, 0, 32, 32, 0x162230);
    addPanel(16, 2, -12, 6, 4, 0xf59e0b);
  } else {
    // 軌道太陽光（強烈なキー）＋地球照（青い下部バウンス）
    addPanel(18, 12, 10, 8, 8, 0xffffff);
    addPanel(0, -12, -14, 36, 20, 0x38bdf8);
    addPanel(-16, 4, -8, 12, 6, 0x1d4ed8);
  }

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  envScene.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    if (m.material) {
      if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
      else m.material.dispose();
    }
  });
  return rt.texture;
}
