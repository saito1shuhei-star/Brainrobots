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
  rilFacePlayer: THREE.CanvasTexture | null;
  rilFaceEnemy: THREE.CanvasTexture | null;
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

/**
 * 軍用コンクリート＆重鋼板テストベース床（乾いたマット質感・オイル染み・警戒線）
 */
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

  // 温かみのある軍用コンクリートグレー・カーキベース
  c.fillStyle = '#474942';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);
  r.fillStyle = '#d4d4d4'; // マット仕上げ
  r.fillRect(0, 0, size, size);

  const tiles = 4;
  const step = size / tiles;
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const v = 68 + Math.floor(rand() * 14);
      c.fillStyle = `rgb(${v + 4}, ${v + 3}, ${v - 4})`;
      c.fillRect(tx * step + 4, ty * step + 4, step - 8, step - 8);

      const roughVal = 195 + Math.floor(rand() * 35);
      r.fillStyle = `rgb(${roughVal}, ${roughVal}, ${roughVal})`;
      r.fillRect(tx * step + 4, ty * step + 4, step - 8, step - 8);
    }
  }

  // 乾いた砂塵・コンクリート骨材グレイン
  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 1.5 + rand() * 4.5;
    const bright = rand() > 0.5;
    c.fillStyle = bright ? 'rgba(218, 210, 190, 0.055)' : 'rgba(24, 24, 20, 0.075)';
    c.fillRect(x, y, w, w);
    b.fillStyle = bright ? 'rgba(205, 205, 205, 0.1)' : 'rgba(55, 55, 55, 0.1)';
    b.fillRect(x, y, w, w);
  }

  // 戦車・重機のオイル汚れ＆タイヤ跡
  for (let i = 0; i < 42; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const rad = 22 + rand() * 78;
    const g = c.createRadialGradient(gx, gy, 2, gx, gy, rad);
    g.addColorStop(0, 'rgba(28, 25, 20, 0.24)');
    g.addColorStop(1, 'rgba(28, 25, 20, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(gx, gy, rad, 0, Math.PI * 2);
    c.fill();

    const rg = r.createRadialGradient(gx, gy, 2, gx, gy, rad);
    rg.addColorStop(0, 'rgba(130, 130, 130, 0.32)');
    rg.addColorStop(1, 'rgba(130, 130, 130, 0)');
    r.fillStyle = rg;
    r.beginPath();
    r.arc(gx, gy, rad, 0, Math.PI * 2);
    r.fill();
  }

  // コンクリート伸縮目地
  c.strokeStyle = '#252622';
  c.lineWidth = 5;
  b.strokeStyle = '#1f1f1f';
  b.lineWidth = 6;
  for (let i = 0; i <= tiles; i++) {
    const pos = i * step;
    for (const ctx of [c, b]) {
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, size);
      ctx.moveTo(0, pos);
      ctx.lineTo(size, pos);
      ctx.stroke();
    }
  }

  // かすれた軍用黄白ペイント誘導ライン
  c.strokeStyle = 'rgba(218, 174, 68, 0.42)';
  c.lineWidth = 10;
  c.setLineDash([42, 22]);
  c.beginPath();
  c.moveTo(0, size * 0.5);
  c.lineTo(size, size * 0.5);
  c.stroke();
  c.setLineDash([]);

  c.strokeStyle = 'rgba(225, 222, 206, 0.24)';
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(size * 0.5, 0);
  c.lineTo(size * 0.5, size);
  c.stroke();

  const rep = { repeatX: 12, repeatY: 12, anisotropy: 8 };
  return {
    map: toTexture(cCanvas, { srgb: true, ...rep }),
    normalMap: heightCanvasToNormalTexture(bCanvas, 2.0, rep),
    bumpMap: toTexture(bCanvas, rep),
    roughnessMap: toTexture(rCanvas, rep),
  };
}

/**
 * 艶消しミリタリー鋳造鋼板＆リベット塗装テクスチャ
 * （溶接シーム・丸型リベット・塗装剥がれチッピング・オイル垂れ・白ステンシル）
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

  // 乗算用ニュートラルマット塗装ベース（Ril風クリーム／ヴィンテージティール／オレンジが綺麗に発色する明調ベース）
  c.fillStyle = '#f0eee6';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);
  r.fillStyle = '#c4c4c4'; // 艶消しマット塗装
  r.fillRect(0, 0, size, size);

  // 繊細な塗装粒・手描き風の微細チッピング（泥っぽくせず清潔なミリタリー塗装感）
  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const sz = 1.5 + rand() * 3.8;
    const hi = rand() > 0.5;
    c.fillStyle = hi ? 'rgba(255,253,246,0.04)' : 'rgba(48,44,36,0.038)';
    c.fillRect(x, y, sz, sz);
    b.fillStyle = hi ? 'rgba(165,165,165,0.1)' : 'rgba(92,92,92,0.1)';
    b.fillRect(x, y, sz, sz);
    r.fillStyle = hi ? 'rgba(225,225,225,0.07)' : 'rgba(175,175,175,0.07)';
    r.fillRect(x, y, sz, sz);
  }

  // さりげない軽微なエッジ擦れ・オイル滲み
  for (let i = 0; i < 36; i++) {
    const x = rand() * size;
    const y = rand() * (size - 60);
    const len = 24 + rand() * 72;
    const g = c.createLinearGradient(x, y, x, y + len);
    g.addColorStop(0, 'rgba(56, 48, 38, 0.11)');
    g.addColorStop(1, 'rgba(56, 48, 38, 0)');
    c.fillStyle = g;
    c.fillRect(x, y, 1.5 + rand() * 2.8, len);
  }

  // 溶接パネル分割線＋エッジの微細チッピング（塗装擦れ）
  const drawWeldSeam = (x1: number, y1: number, x2: number, y2: number, w = 3.2) => {
    c.strokeStyle = 'rgba(42, 38, 32, 0.62)';
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();

    // 剥がれ掛けたエッジハイライト
    c.strokeStyle = 'rgba(244, 240, 224, 0.28)';
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(x1 + 2.5, y1 + 2.5);
    c.lineTo(x2 + 2.5, y2 + 2.5);
    c.stroke();

    b.strokeStyle = '#202020';
    b.lineWidth = w + 1.4;
    b.beginPath();
    b.moveTo(x1, y1);
    b.lineTo(x2, y2);
    b.stroke();

    r.strokeStyle = '#909090'; // エッジ擦れはわずかに金属露出
    r.lineWidth = w + 1;
    b.beginPath();
    r.beginPath();
    r.moveTo(x1, y1);
    r.lineTo(x2, y2);
    r.stroke();
  };

  for (const p of [256, 512, 768]) {
    drawWeldSeam(p, 0, p, size, 3.0);
    drawWeldSeam(0, p, size, p, 3.0);
  }

  // 鳥山メカ風・丸角点検ハッチと丸型ドームリベット群
  for (let y = 0; y < size; y += 256) {
    for (let x = 0; x < size; x += 256) {
      // 各パネルの周囲に丸い膨らみリベットを等間隔配置
      const rivets = [22, 76, 180, 234];
      for (const rx of rivets) {
        for (const ry of [22, 234]) {
          // ドームリベット影＋本体
          c.fillStyle = 'rgba(34, 30, 24, 0.45)';
          c.beginPath();
          c.arc(x + rx + 1.5, y + ry + 1.5, 5.2, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = 'rgba(235, 232, 220, 0.72)';
          c.beginPath();
          c.arc(x + rx, y + ry, 4.6, 0, Math.PI * 2);
          c.fill();

          const rg = b.createRadialGradient(x + rx - 1, y + ry - 1, 0.5, x + rx, y + ry, 5.4);
          rg.addColorStop(0, '#f0f0f0');
          rg.addColorStop(0.7, '#b0b0b0');
          rg.addColorStop(1, '#505050');
          b.fillStyle = rg;
          b.beginPath();
          b.arc(x + rx, y + ry, 5.4, 0, Math.PI * 2);
          b.fill();
        }
      }
    }
  }

  // 軍用ステンシルマーキング（白の番号＆警戒バー、かすれ風）
  c.fillStyle = 'rgba(244, 241, 228, 0.52)';
  c.font = 'bold 40px monospace';
  c.fillText('01', 292, 92);
  c.fillRect(292, 102, 54, 5);
  c.fillStyle = 'rgba(214, 152, 42, 0.62)';
  c.fillRect(552, 294, 48, 12);
  c.fillStyle = 'rgba(38, 35, 30, 0.55)';
  c.fillRect(566, 294, 10, 12);
  c.fillRect(584, 294, 10, 12);

  const opts = { repeatX: 1, repeatY: 1, anisotropy: 8 };
  return {
    map: toTexture(cCanvas, { srgb: true, ...opts }),
    normalMap: heightCanvasToNormalTexture(bCanvas, 2.3, opts),
    bumpMap: toTexture(bCanvas, opts),
    roughnessMap: toTexture(rCanvas, opts),
  };
}

/**
 * 艶消しゴム・ジャバラブーツ＆軍用キャンバス織り目テクスチャ
 */
function buildCarbonWeaveSet(): PbrTextureSet {
  const size = 256;
  const col = createCanvas(size, size);
  const bump = createCanvas(size, size);
  const rough = createCanvas(size, size);
  if (!col || !bump || !rough) return emptyPbr();

  const [cCanvas, c] = col;
  const [bCanvas, b] = bump;
  const [rCanvas, r] = rough;

  c.fillStyle = '#2c2e29';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#606060';
  b.fillRect(0, 0, size, size);
  r.fillStyle = '#dcdcdc';
  r.fillRect(0, 0, size, size);

  const cell = 16;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const diag = ((x / cell + y / cell) & 1) === 0;
      c.fillStyle = diag ? '#393c35' : '#262823';
      c.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      b.fillStyle = diag ? '#c0c0c0' : '#787878';
      b.fillRect(x + 2, y + 2, cell - 4, cell - 4);
    }
  }

  const opts = { repeatX: 3, repeatY: 3, anisotropy: 4 };
  return {
    map: toTexture(cCanvas, { srgb: true, ...opts }),
    normalMap: heightCanvasToNormalTexture(bCanvas, 1.5, opts),
    bumpMap: toTexture(bCanvas, opts),
    roughnessMap: toTexture(rCanvas, opts),
  };
}

/**
 * 虫型軍用ロボット用：スモーク琥珀色ハニカム透過翅（非ネオン・機械脈絡）
 */
function buildInsectWingTexture(): THREE.CanvasTexture | null {
  const size = 512;
  const created = createCanvas(size, size);
  if (!created) return null;
  const [canvas, c] = created;

  const grad = c.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, 'rgba(210, 198, 152, 0.52)');
  grad.addColorStop(0.5, 'rgba(182, 178, 146, 0.34)');
  grad.addColorStop(1, 'rgba(128, 122, 96, 0.56)');
  c.fillStyle = grad;
  c.fillRect(0, 0, size, size);

  c.strokeStyle = 'rgba(56, 52, 42, 0.65)';
  c.lineWidth = 2.4;
  const r = 26;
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

  c.strokeStyle = 'rgba(42, 38, 32, 0.85)';
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(0, size * 0.16);
  c.quadraticCurveTo(size * 0.5, size * 0.12, size, size * 0.28);
  c.moveTo(0, size * 0.48);
  c.quadraticCurveTo(size * 0.46, size * 0.45, size * 0.94, size * 0.64);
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

  c.fillStyle = '#5c5a52';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);
  r.fillStyle = '#e0e0e0';
  r.fillRect(0, 0, size, size);

  for (let i = 0; i < 6000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const sz = 1 + rand() * 3.5;
    const hi = rand() > 0.5;
    c.fillStyle = hi ? 'rgba(232, 224, 206, 0.07)' : 'rgba(24, 22, 18, 0.1)';
    c.fillRect(x, y, sz, sz);
    b.fillStyle = hi ? 'rgba(218,218,218,0.12)' : 'rgba(38,38,38,0.12)';
    b.fillRect(x, y, sz, sz);
  }

  c.strokeStyle = '#33312b';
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
  c.fillStyle = '#262420';
  c.fillRect(0, stripeY, size, 48);
  c.fillStyle = '#d49a2a';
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

  c.fillStyle = '#5a564e';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);

  for (let i = 0; i < 4500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 1 + rand() * 5;
    const v = 65 + Math.floor(rand() * 70);
    c.fillStyle = `rgba(${v + 8}, ${v + 4}, ${v - 2}, 0.25)`;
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

    c.fillStyle = 'rgba(24, 22, 18, 0.25)';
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

  c.fillStyle = '#182b3c';
  c.fillRect(0, 0, size, size);
  b.fillStyle = '#707070';
  b.fillRect(0, 0, size, size);

  const cellW = 32;
  const cellH = 64;
  for (let y = 0; y < size; y += cellH) {
    for (let x = 0; x < size; x += cellW) {
      c.fillStyle = '#20384e';
      c.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);
      c.strokeStyle = 'rgba(195, 208, 218, 0.3)';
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
  sea.addColorStop(0.1, '#18446b');
  sea.addColorStop(0.5, '#13375a');
  sea.addColorStop(0.9, '#174066');
  sea.addColorStop(1, '#dbeafe');
  c.fillStyle = sea;
  c.fillRect(0, 0, w, h);

  for (let i = 0; i < 42; i++) {
    const cx = rand() * w;
    const cy = 60 + rand() * (h - 120);
    const rx = 28 + rand() * 88;
    const ry = 18 + rand() * 54;
    const g = c.createRadialGradient(cx, cy, 4, cx, cy, Math.max(rx, ry));
    g.addColorStop(0, rand() > 0.4 ? '#4b6b46' : '#8b7958');
    g.addColorStop(0.65, '#3b573b');
    g.addColorStop(1, 'rgba(59, 87, 59, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(cx, cy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    c.fill();
  }

  for (let i = 0; i < 110; i++) {
    const cx = rand() * w;
    const cy = 24 + rand() * (h - 48);
    const rx = 24 + rand() * 110;
    const ry = 6 + rand() * 20;
    const g = c.createRadialGradient(cx, cy, 2, cx, cy, rx);
    g.addColorStop(0, 'rgba(244, 244, 238, 0.52)');
    g.addColorStop(0.6, 'rgba(224, 228, 224, 0.22)');
    g.addColorStop(1, 'rgba(224, 228, 224, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(cx, cy, rx, ry, (rand() - 0.5) * 0.5, 0, Math.PI * 2);
    c.fill();
  }

  return toTexture(canvas, { srgb: true, repeatX: 1, repeatY: 1, anisotropy: 4 });
}

/**
 * Ril（リル）風 愛嬌たっぷりドットマトリクスLEDフェイスバイザーテクスチャ
 * （丸い黒モニター＋大きな発光ピクセル丸目＋白い瞳のハイライト＋頬の3本線）
 */
function buildRilFaceTexture(team: 'player' | 'enemy'): THREE.CanvasTexture | null {
  const w = 512;
  const h = 256;
  const pair = createCanvas(w, h);
  if (!pair) return null;
  const [canvas, c] = pair;

  // 深いマットブラックのフェイスパネル背景
  c.fillStyle = '#0e1112';
  c.fillRect(0, 0, w, h);

  // 内側モニター面のわずかな丸みグラデーション
  const bgGrad = c.createRadialGradient(w * 0.5, h * 0.42, 18, w * 0.5, h * 0.5, w * 0.52);
  bgGrad.addColorStop(0, '#181d1e');
  bgGrad.addColorStop(1, '#090b0c');
  c.fillStyle = bgGrad;
  c.fillRect(0, 0, w, h);

  const isPlayer = team === 'player';
  const eyeY = h * 0.51;
  const eyeRadius = isPlayer ? 66 : 60;
  const eyePositions = [w * 0.33, w * 0.67];

  for (let idx = 0; idx < 2; idx++) {
    const ex = eyePositions[idx];

    // 柔らかな内側LEDハロー（ギラつかず温かみのある光）
    const glow = c.createRadialGradient(ex, eyeY, eyeRadius * 0.25, ex, eyeY, eyeRadius * 1.48);
    if (isPlayer) {
      glow.addColorStop(0, 'rgba(255, 224, 58, 0.45)');
      glow.addColorStop(0.65, 'rgba(255, 190, 24, 0.14)');
      glow.addColorStop(1, 'rgba(255, 180, 20, 0)');
    } else {
      glow.addColorStop(0, 'rgba(255, 118, 42, 0.45)');
      glow.addColorStop(0.65, 'rgba(235, 72, 34, 0.14)');
      glow.addColorStop(1, 'rgba(235, 72, 34, 0)');
    }
    c.fillStyle = glow;
    c.beginPath();
    c.arc(ex, eyeY, eyeRadius * 1.48, 0, Math.PI * 2);
    c.fill();

    // メインの丸い発光LED目玉
    c.save();
    c.beginPath();
    c.arc(ex, eyeY, eyeRadius, 0, Math.PI * 2);
    c.clip();

    const coreGrad = c.createRadialGradient(ex, eyeY, 6, ex, eyeY, eyeRadius);
    if (isPlayer) {
      coreGrad.addColorStop(0, '#fff47d');
      coreGrad.addColorStop(0.55, '#ffd824');
      coreGrad.addColorStop(1, '#f09c0e');
    } else {
      coreGrad.addColorStop(0, '#ffd478');
      coreGrad.addColorStop(0.5, '#ff7a26');
      coreGrad.addColorStop(1, '#c9381c');
    }
    c.fillStyle = coreGrad;
    c.fillRect(ex - eyeRadius, eyeY - eyeRadius, eyeRadius * 2, eyeRadius * 2);

    // ドットマトリクスLEDのピクセル格子（Ril正面写真そのままの質感！）
    const step = 9;
    c.strokeStyle = isPlayer ? 'rgba(175, 110, 0, 0.34)' : 'rgba(120, 24, 10, 0.36)';
    c.lineWidth = 1.6;
    for (let gx = ex - eyeRadius; gx <= ex + eyeRadius; gx += step) {
      c.beginPath();
      c.moveTo(gx, eyeY - eyeRadius);
      c.lineTo(gx, eyeY + eyeRadius);
      c.stroke();
    }
    for (let gy = eyeY - eyeRadius; gy <= eyeY + eyeRadius; gy += step) {
      c.beginPath();
      c.moveTo(ex - eyeRadius, gy);
      c.lineTo(ex + eyeRadius, gy);
      c.stroke();
    }

    // 中央の可愛らしい白い丸瞳ハイライト
    c.fillStyle = '#fffef4';
    c.beginPath();
    c.arc(ex, eyeY, isPlayer ? 13 : 11, 0, Math.PI * 2);
    c.fill();

    // 敵機のみ、少しお茶目なキリッと眉マスク（レッドリボン軍メカ風の愛嬌ある悪役感）
    if (!isPlayer) {
      c.fillStyle = '#0d1011';
      c.beginPath();
      if (idx === 0) {
        c.moveTo(ex - eyeRadius - 6, eyeY - eyeRadius - 6);
        c.lineTo(ex + eyeRadius + 6, eyeY - eyeRadius - 6);
        c.lineTo(ex + eyeRadius + 6, eyeY - 10);
        c.lineTo(ex - eyeRadius - 6, eyeY - 38);
      } else {
        c.moveTo(ex - eyeRadius - 6, eyeY - eyeRadius - 6);
        c.lineTo(ex + eyeRadius + 6, eyeY - eyeRadius - 6);
        c.lineTo(ex + eyeRadius + 6, eyeY - 38);
        c.lineTo(ex - eyeRadius - 6, eyeY - 10);
      }
      c.closePath();
      c.fill();
    }
    c.restore();
  }

  // 両脇の愛嬌3本線マーク（Rilのチャームポイント！）
  c.strokeStyle = isPlayer ? '#f6f2e2' : '#f2b866';
  c.lineWidth = 7.5;
  c.lineCap = 'round';
  const leftX = w * 0.135;
  const rightX = w * 0.865;
  const offsets: [number, number, number][] = [
    [-22, -0.34, 18],
    [0, 0.0, 20],
    [22, 0.34, 18],
  ];
  for (const [dy, tilt, len] of offsets) {
    // 左側3本
    c.beginPath();
    c.moveTo(leftX - Math.cos(tilt) * len * 0.5, eyeY + dy - Math.sin(tilt) * len * 0.5);
    c.lineTo(leftX + Math.cos(tilt) * len * 0.5, eyeY + dy + Math.sin(tilt) * len * 0.5);
    c.stroke();
    // 右側3本（左右対称）
    c.beginPath();
    c.moveTo(rightX - Math.cos(-tilt) * len * 0.5, eyeY + dy - Math.sin(-tilt) * len * 0.5);
    c.lineTo(rightX + Math.cos(-tilt) * len * 0.5, eyeY + dy + Math.sin(-tilt) * len * 0.5);
    c.stroke();
  }

  // 画面上部のうっすらしたガラス映り込み（控えめ）
  const gloss = c.createLinearGradient(0, 10, 0, 74);
  gloss.addColorStop(0, 'rgba(255, 252, 240, 0.09)');
  gloss.addColorStop(1, 'rgba(255, 252, 240, 0)');
  c.fillStyle = gloss;
  c.fillRect(28, 14, w - 56, 56);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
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
      rilFacePlayer: buildRilFaceTexture('player'),
      rilFaceEnemy: buildRilFaceTexture('enemy'),
    };
  }
  return cachedTextures;
}

/**
 * ギラつきを抑えた自然昼光／格納庫ディフューズ IBL 環境マップ（PMREM）
 * 艶消し軍用塗装と鋳鉄・オイル鋼の丸みのある立体陰影を引き出す
 */
export function buildProceduralEnvironmentMap(
  renderer: THREE.WebGLRenderer,
  mode: 'hangar' | 'orbital' | 'showroom',
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(
    mode === 'orbital' ? 0x0b1018 : mode === 'showroom' ? 0x3b3d38 : 0x2f332e,
  );

  const addDiffusePanel = (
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
    // 乾いた昼光の整備工場・砂漠飛行場ディフューズ（ギラつきゼロ）
    addDiffusePanel(10, 16, 10, 26, 20, 1.55, 1.48, 1.32);
    addDiffusePanel(-14, 12, -8, 22, 16, 0.85, 0.98, 1.08);
    addDiffusePanel(0, -10, 0, 38, 38, 0.42, 0.38, 0.3);
    addDiffusePanel(14, 3, -12, 14, 8, 1.15, 0.92, 0.62);
  } else if (mode === 'hangar') {
    // 軍用車両格納庫の温かい工業灯＋天窓自然光
    addDiffusePanel(0, 15, -10, 26, 5, 1.35, 1.28, 1.12);
    addDiffusePanel(0, 15, 10, 26, 5, 1.38, 1.3, 1.15);
    addDiffusePanel(-16, 8, 0, 16, 8, 0.78, 0.86, 0.92);
    addDiffusePanel(16, 8, 0, 16, 8, 1.15, 0.96, 0.72);
    addDiffusePanel(0, -10, 0, 36, 36, 0.36, 0.34, 0.28);
  } else {
    // 軌道太陽光（自然白）＋地球照
    addDiffusePanel(18, 12, 10, 10, 10, 2.2, 2.1, 1.95);
    addDiffusePanel(0, -12, -14, 36, 20, 0.48, 0.82, 1.15);
    addDiffusePanel(-16, 4, -8, 14, 6, 0.32, 0.44, 0.68);
  }

  const rt = pmrem.fromScene(envScene, 0.08);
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
 * 大気グラデーションスカイドーム（砂漠昼空／軍用格納庫／丸の内夕暮れ）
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
