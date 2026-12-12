import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture | null;
  normalMap: THREE.CanvasTexture | null;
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
  insectWing: THREE.CanvasTexture | null;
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

/**
 * グレースケール高さマップから Sobel フィルタで高品質な接線空間 Normal Map（RGB）を生成
 */
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  options: { repeatX?: number; repeatY?: number; anisotropy?: number } = {},
): THREE.CanvasTexture | null {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d');
  const dst = createCanvas(w, h);
  if (!srcCtx || !dst) return null;

  const srcData = srcCtx.getImageData(0, 0, w, h).data;
  const [nCanvas, nCtx] = dst;
  const outImg = nCtx.createImageData(w, h);
  const out = outImg.data;

  const sample = (x: number, y: number): number => {
    const wx = (x + w) % w;
    const wy = (y + h) % h;
    return srcData[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nx = -dX;
      const ny = -dY;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      const idx = (y * w + x) * 4;
      out[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  nCtx.putImageData(outImg, 0, 0);
  return toTexture(nCanvas, {
    srgb: false,
    repeatX: options.repeatX,
    repeatY: options.repeatY,
    anisotropy: options.anisotropy,
  });
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function emptyPbr(): PbrTextureSet {
  return { map: null, normalMap: null, bumpMap: null, roughnessMap: null };
}

function buildHangarFloorSet(): PbrTextureSet {
  const size = 1024;
  const col = createCanvas(size, size);
  const bump = createCanvas(size, size);
  const rough = createCanvas(size, size);
  if (!col || !bump || !rough) return emptyPbr();

  const [cCanvas, c] = col;
  const [bCanvas, b] = bump;
  const [rCanvas, r] = rough;
  const rand = seededRand(4021);

  c.fillStyle = '#18222f';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);
  r.fillStyle = '#888888';
  r.fillRect(0, 0, size, size);

  const tiles = 4;
  const step = size / tiles;
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const shade = 22 + Math.floor(rand() * 14);
      c.fillStyle = `rgb(${shade}, ${shade + 9}, ${shade + 19})`;
      c.fillRect(tx * step + 4, ty * step + 4, step - 8, step - 8);

      const roughVal = 92 + Math.floor(rand() * 58);
      r.fillStyle = `rgb(${roughVal}, ${roughVal}, ${roughVal})`;
      r.fillRect(tx * step + 4, ty * step + 4, step - 8, step - 8);
    }
  }

  for (let i = 0; i < 4800; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 12 + rand() * 58;
    const bright = rand() > 0.5;
    c.fillStyle = bright ? 'rgba(205, 228, 250, 0.036)' : 'rgba(4, 8, 14, 0.055)';
    c.fillRect(x, y, w, 1.4);
    b.fillStyle = bright ? 'rgba(215, 215, 215, 0.08)' : 'rgba(45, 45, 45, 0.08)';
    b.fillRect(x, y, w, 1.4);
    r.fillStyle = bright ? 'rgba(65, 65, 65, 0.07)' : 'rgba(200, 200, 200, 0.07)';
    r.fillRect(x, y, w, 2);
  }

  // 光沢オイル反射スポット（ウェットな格納庫床演出）
  for (let i = 0; i < 52; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const rad = 20 + rand() * 74;
    const g = c.createRadialGradient(gx, gy, 2, gx, gy, rad);
    g.addColorStop(0, 'rgba(6, 12, 20, 0.24)');
    g.addColorStop(1, 'rgba(6, 12, 20, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(gx, gy, rad, 0, Math.PI * 2);
    c.fill();

    const rg = r.createRadialGradient(gx, gy, 2, gx, gy, rad);
    rg.addColorStop(0, 'rgba(42, 42, 42, 0.42)');
    rg.addColorStop(1, 'rgba(42, 42, 42, 0)');
    r.fillStyle = rg;
    r.beginPath();
    r.arc(gx, gy, rad, 0, Math.PI * 2);
    r.fill();
  }

  c.strokeStyle = '#080d14';
  c.lineWidth = 5;
  b.strokeStyle = '#181818';
  b.lineWidth = 6;
  r.strokeStyle = '#e8e8e8';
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

  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const x0 = tx * step;
      const y0 = ty * step;
      c.strokeStyle = 'rgba(165, 204, 238, 0.16)';
      c.lineWidth = 2;
      c.strokeRect(x0 + 5, y0 + 5, step - 10, step - 10);

      for (const rx of [16, step - 16]) {
        for (const ry of [16, step - 16]) {
          c.fillStyle = '#3b4e63';
          c.beginPath();
          c.arc(x0 + rx, y0 + ry, 3.3, 0, Math.PI * 2);
          c.fill();
          b.fillStyle = '#dcdcdc';
          b.beginPath();
          b.arc(x0 + rx, y0 + ry, 3.6, 0, Math.PI * 2);
          b.fill();
        }
      }
    }
  }

  c.strokeStyle = 'rgba(245, 158, 11, 0.32)';
  c.lineWidth = 8;
  c.setLineDash([36, 20]);
  c.beginPath();
  c.moveTo(0, size * 0.5);
  c.lineTo(size, size * 0.5);
  c.stroke();
  c.setLineDash([]);

  c.strokeStyle = 'rgba(56, 189, 248, 0.25)';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(size * 0.5, 0);
  c.lineTo(size * 0.5, size);
  c.stroke();

  const rep = { repeatX: 12, repeatY: 12, anisotropy: 8 };
  return {
    map: toTexture(cCanvas, { srgb: true, ...rep }),
    normalMap: heightCanvasToNormalTexture(bCanvas, 2.2, rep),
    bumpMap: toTexture(bCanvas, rep),
    roughnessMap: toTexture(rCanvas, rep),
  };
}

/**
 * 1024px 高精細メカ装甲 CNC 切削パネル・スジ彫り・マイクロリベット・エッジハイライト
 */
function buildArmorMetalSet(): PbrTextureSet {
  const size = 1024;
  const col = createCanvas(size, size);
  const bump = createCanvas(size, size);
  const rough = createCanvas(size, size);
  if (!col || !bump || !rough) return emptyPbr();

  const [cCanvas, c] = col;
  const [bCanvas, b] = bump;
  const [rCanvas, r] = rough;
  const rand = seededRand(8813);

  c.fillStyle = '#e4ebf3';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);
  r.fillStyle = '#686868';
  r.fillRect(0, 0, size, size);

  // パネル区画ごとの繊細なトーン差（MG/RGメカのパネル色分け）
  const panels: [number, number, number, number, string, string][] = [
    [0, 0, 512, 512, '#e6edf5', '#5e5e5e'],
    [512, 0, 512, 256, '#dce5ef', '#727272'],
    [512, 256, 512, 256, '#eaf0f7', '#5a5a5a'],
    [0, 512, 256, 512, '#d8e2ec', '#767676'],
    [256, 512, 768, 512, '#e3ebf3', '#626262'],
  ];
  for (const [px, py, pw, ph, fill, rFill] of panels) {
    c.fillStyle = fill;
    c.fillRect(px, py, pw, ph);
    r.fillStyle = rFill;
    r.fillRect(px, py, pw, ph);
  }

  // 精密ブラッシュド金属ヘアライン
  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 30 + rand() * 140;
    const hi = rand() > 0.5;
    c.fillStyle = hi ? 'rgba(255,255,255,0.055)' : 'rgba(22,34,48,0.048)';
    c.fillRect(x, y, len, 1);
    b.fillStyle = hi ? 'rgba(218,218,218,0.065)' : 'rgba(42,42,42,0.065)';
    b.fillRect(x, y, len, 1);
    r.fillStyle = hi ? 'rgba(54,54,54,0.07)' : 'rgba(168,168,168,0.07)';
    r.fillRect(x, y, len, 1.5);
  }

  // 深いスジ彫りパネルライン＋斜めメンテナンスハッチ
  const drawSeam = (x1: number, y1: number, x2: number, y2: number, w = 3) => {
    c.strokeStyle = 'rgba(18, 28, 40, 0.52)';
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();

    // エッジ微細ハイライト（光沢塗装のエッジ表現）
    c.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(x1 + 2, y1 + 2);
    c.lineTo(x2 + 2, y2 + 2);
    c.stroke();

    b.strokeStyle = '#181818';
    b.lineWidth = w + 1.2;
    b.beginPath();
    b.moveTo(x1, y1);
    b.lineTo(x2, y2);
    b.stroke();

    r.strokeStyle = '#d4d4d4';
    r.lineWidth = w + 1;
    r.beginPath();
    r.moveTo(x1, y1);
    r.lineTo(x2, y2);
    r.stroke();
  };

  for (const p of [256, 512, 768]) {
    drawSeam(p, 0, p, size, 2.8);
    drawSeam(0, p, size, p, 2.8);
  }
  // 対角テクニカルカットライン
  drawSeam(64, 64, 192, 64, 2);
  drawSeam(192, 64, 224, 96, 2);
  drawSeam(224, 96, 224, 210, 2);
  drawSeam(560, 560, 720, 560, 2);
  drawSeam(720, 560, 744, 584, 2);
  drawSeam(744, 584, 744, 710, 2);

  // 凹型放熱スリットルーバー
  for (let i = 0; i < 5; i++) {
    const sy = 310 + i * 22;
    c.fillStyle = 'rgba(16, 24, 34, 0.55)';
    c.fillRect(58, sy, 130, 9);
    b.fillStyle = '#1c1c1c';
    b.fillRect(58, sy, 130, 9);
  }

  // マイクロコーションマーキング（精密プラモデル風アクセント）
  c.fillStyle = 'rgba(234, 88, 12, 0.62)';
  c.fillRect(284, 28, 36, 8);
  c.fillStyle = 'rgba(14, 165, 233, 0.58)';
  c.fillRect(540, 284, 42, 6);
  c.fillStyle = 'rgba(30, 41, 59, 0.5)';
  c.fillRect(284, 42, 72, 3);
  c.fillRect(284, 49, 48, 3);

  // 皿ボルトリベット群
  for (let y = 26; y < size; y += 256) {
    for (let x = 26; x < size; x += 256) {
      for (const ox of [0, 204]) {
        for (const oy of [0, 204]) {
          c.fillStyle = 'rgba(20, 30, 44, 0.62)';
          c.beginPath();
          c.arc(x + ox, y + oy, 3.6, 0, Math.PI * 2);
          c.fill();
          c.strokeStyle = 'rgba(255,255,255,0.38)';
          c.lineWidth = 1;
          c.stroke();

          b.fillStyle = '#222222';
          b.beginPath();
          b.arc(x + ox, y + oy, 4.0, 0, Math.PI * 2);
          b.fill();
        }
      }
    }
  }

  const opts = { repeatX: 1, repeatY: 1, anisotropy: 8 };
  return {
    map: toTexture(cCanvas, { srgb: true, ...opts }),
    normalMap: heightCanvasToNormalTexture(bCanvas, 2.4, opts),
    bumpMap: toTexture(bCanvas, opts),
    roughnessMap: toTexture(rCanvas, opts),
  };
}

function buildCarbonWeaveSet(): PbrTextureSet {
  const size = 256;
  const col = createCanvas(size, size);
  const bump = createCanvas(size, size);
  const rough = createCanvas(size, size);
  if (!col || !bump || !rough) return emptyPbr();

  const [cCanvas, c] = col;
  const [bCanvas, b] = bump;
  const [rCanvas, r] = rough;

  c.fillStyle = '#18202a';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#505050';
  b.fillRect(0, 0, size, size);
  r.fillStyle = '#686868';
  r.fillRect(0, 0, size, size);

  const cell = 16;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const diag = ((x / cell + y / cell) & 1) === 0;
      const g = diag
        ? c.createLinearGradient(x, y, x + cell, y)
        : c.createLinearGradient(x, y, x, y + cell);
      g.addColorStop(0, '#121820');
      g.addColorStop(0.5, '#435164');
      g.addColorStop(1, '#121820');
      c.fillStyle = g;
      c.fillRect(x + 1, y + 1, cell - 2, cell - 2);

      b.fillStyle = diag ? '#d8d8d8' : '#8a8a8a';
      b.fillRect(x + 2, y + 2, cell - 4, cell - 4);
      r.fillStyle = diag ? '#424242' : '#848484';
      r.fillRect(x + 1, y + 1, cell - 2, cell - 2);
    }
  }

  const opts = { repeatX: 3, repeatY: 3, anisotropy: 4 };
  return {
    map: toTexture(cCanvas, { srgb: true, ...opts }),
    normalMap: heightCanvasToNormalTexture(bCanvas, 1.8, opts),
    bumpMap: toTexture(bCanvas, opts),
    roughnessMap: toTexture(rCanvas, opts),
  };
}

/**
 * 虫型ロボット用：透過六角脈絡サイバー翅テクスチャ
 */
function buildInsectWingTexture(): THREE.CanvasTexture | null {
  const size = 512;
  const created = createCanvas(size, size);
  if (!created) return null;
  const [canvas, c] = created;

  const grad = c.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, 'rgba(34, 211, 238, 0.55)');
  grad.addColorStop(0.45, 'rgba(56, 189, 248, 0.28)');
  grad.addColorStop(0.8, 'rgba(168, 85, 247, 0.36)');
  grad.addColorStop(1, 'rgba(34, 211, 238, 0.65)');
  c.fillStyle = grad;
  c.fillRect(0, 0, size, size);

  // 六角ハニカム翅脈
  c.strokeStyle = 'rgba(224, 242, 254, 0.72)';
  c.lineWidth = 2.2;
  const r = 24;
  const dx = r * 1.5;
  const dy = r * Math.sqrt(3);
  for (let row = -1; row < size / dy + 2; row++) {
    for (let col = -1; col < size / dx + 2; col++) {
      const cx = col * dx;
      const cy = row * dy + (col % 2 === 0 ? 0 : dy * 0.5);
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.closePath();
      c.stroke();
    }
  }

  // 主翅脈ライン
  c.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(0, size * 0.15);
  c.quadraticCurveTo(size * 0.5, size * 0.1, size, size * 0.25);
  c.moveTo(0, size * 0.45);
  c.quadraticCurveTo(size * 0.45, size * 0.42, size * 0.95, size * 0.62);
  c.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function buildCoverConcreteSet(): PbrTextureSet {
  const size = 512;
  const col = createCanvas(size, size);
  const bump = createCanvas(size, size);
  const rough = createCanvas(size, size);
  if (!col || !bump || !rough) return emptyPbr();

  const [cCanvas, c] = col;
  const [bCanvas, b] = bump;
  const [rCanvas, r] = rough;
  const rand = seededRand(5150);

  c.fillStyle = '#2d3948';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);
  r.fillStyle = '#c4c4c4';
  r.fillRect(0, 0, size, size);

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

  c.strokeStyle = '#151e29';
  c.lineWidth = 6;
  c.strokeRect(12, 12, size - 24, size - 24);
  b.strokeStyle = '#202020';
  b.lineWidth = 8;
  b.strokeRect(12, 12, size - 24, size - 24);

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

  const opts = { repeatX: 1, repeatY: 1, anisotropy: 8 };
  return {
    map: toTexture(cCanvas, { srgb: true, ...opts }),
    normalMap: heightCanvasToNormalTexture(bCanvas, 2.0, opts),
    bumpMap: toTexture(bCanvas, opts),
    roughnessMap: toTexture(rCanvas, opts),
  };
}

function buildDebrisRockSet(): PbrTextureSet {
  const size = 512;
  const col = createCanvas(size, size);
  const bump = createCanvas(size, size);
  if (!col || !bump) return emptyPbr();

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

  const opts = { repeatX: 1, repeatY: 1, anisotropy: 4 };
  return {
    map: toTexture(cCanvas, { srgb: true, ...opts }),
    normalMap: heightCanvasToNormalTexture(bCanvas, 2.5, opts),
    bumpMap: toTexture(bCanvas, opts),
    roughnessMap: null,
  };
}

function buildSolarPanelSet(): PbrTextureSet {
  const size = 256;
  const col = createCanvas(size, size);
  const bump = createCanvas(size, size);
  if (!col || !bump) return emptyPbr();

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

  const opts = { repeatX: 2, repeatY: 2, anisotropy: 4 };
  return {
    map: toTexture(cCanvas, { srgb: true, ...opts }),
    normalMap: heightCanvasToNormalTexture(bCanvas, 1.8, opts),
    bumpMap: toTexture(bCanvas, opts),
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

  const sea = c.createLinearGradient(0, 0, 0, h);
  sea.addColorStop(0, '#dbeafe');
  sea.addColorStop(0.1, '#0b3872');
  sea.addColorStop(0.5, '#072a5e');
  sea.addColorStop(0.9, '#0a356d');
  sea.addColorStop(1, '#dbeafe');
  c.fillStyle = sea;
  c.fillRect(0, 0, w, h);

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

  c.fillStyle = 'rgba(253, 224, 71, 0.35)';
  for (let i = 0; i < 180; i++) {
    const x = rand() * w;
    const y = 90 + rand() * (h - 180);
    c.fillRect(x, y, 1.8, 1.8);
  }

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
      insectWing: buildInsectWingTexture(),
      earthSurface: buildEarthTexture(),
    };
  }
  return cachedTextures;
}

/**
 * 外部HDRファイル不要の高ダイナミックレンジ（HDR > 1.0）スタジオ IBL 環境マップ（PMREM）
 * クリアコート塗装・チタン・クロームピストン・玉虫色甲殻に自動車ショー級の映り込みを与える
 */
export function buildProceduralEnvironmentMap(
  renderer: THREE.WebGLRenderer,
  mode: 'hangar' | 'orbital' | 'showroom',
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(
    mode === 'orbital' ? 0x020714 : mode === 'showroom' ? 0x0c1626 : 0x0b1522,
  );

  const addHdrPanel = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    r: number,
    g: number,
    b: number,
    lookOrigin = true,
  ) => {
    const col = new THREE.Color().setRGB(r, g, b);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        color: col,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    mesh.position.set(x, y, z);
    if (lookOrigin) mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };

  if (mode === 'showroom') {
    // 自動車・ハイエンドメカショールーム用 360° HDRソフトボックス配列
    addHdrPanel(0, 15, -6, 26, 3.6, 3.8, 4.4, 5.2);
    addHdrPanel(0, 15, 8, 26, 3.6, 4.2, 4.2, 4.0);
    addHdrPanel(-15, 8, 6, 16, 4.5, 0.9, 3.6, 5.4);
    addHdrPanel(15, 7, -6, 16, 4.5, 4.8, 2.8, 1.1);
    addHdrPanel(0, 4, -17, 22, 2.2, 1.4, 3.2, 4.8);
    addHdrPanel(0, -10, 0, 36, 36, 0.14, 0.24, 0.36);
  } else if (mode === 'hangar') {
    // 大型ハンガー／市街地用 HDR リニアソフトボックス＋地平線バウンス
    addHdrPanel(0, 15, -10, 24, 3.2, 3.2, 3.8, 4.5);
    addHdrPanel(0, 15, 10, 24, 3.2, 3.5, 3.6, 3.7);
    addHdrPanel(-16, 9, 0, 16, 3.6, 0.8, 2.9, 4.4);
    addHdrPanel(16, 9, 0, 16, 3.6, 3.8, 2.6, 1.4);
    addHdrPanel(0, -10, 0, 34, 34, 0.12, 0.2, 0.3);
    addHdrPanel(16, 2, -12, 7, 4, 3.4, 1.8, 0.4);
  } else {
    // 軌道太陽光（高輝度HDRキー）＋青い地球照バウンス
    addHdrPanel(18, 12, 10, 9, 9, 6.2, 6.0, 5.6);
    addHdrPanel(0, -12, -14, 38, 22, 0.6, 2.6, 4.8);
    addHdrPanel(-16, 4, -8, 14, 6, 0.4, 1.2, 3.6);
  }

  const rt = pmrem.fromScene(envScene, 0.035);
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

/**
 * 大気グラデーションスカイドーム（屋内／丸の内夕暮れ市街地／宇宙）
 */
export function buildAtmosphericSkyDome(
  topHex: number,
  midHex: number,
  horizonHex: number,
  radius = 420,
): THREE.Mesh {
  const geo = new THREE.SphereGeometry(radius, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(topHex) },
      uMid: { value: new THREE.Color(midHex) },
      uHorizon: { value: new THREE.Color(horizonHex) },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, -0.2, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(-0.08, 0.24, h));
        col = mix(col, uTop, smoothstep(0.22, 0.85, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}
